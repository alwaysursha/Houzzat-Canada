/**
 * Canonical per-agent profile photo on User.image.
 *
 * A separate website portrait (branding agent-profile asset) is never
 * overwritten or removed when the headshot changes. Where no separate
 * portrait is stored, public pages use User.image.
 * A stored website portrait is never rewritten by a headshot change.
 * primary agent so a deleted headshot cannot come back through branding.
 * Never infers OWNER as primary.
 * Never copies one agent's photo onto another agent or another workspace.
 */

import { OwnerActivationError } from "@/lib/platform/activation/errors";
import { headshotChangeTouchesWebsitePortrait } from "@/lib/tenancy/agent-photo";
import { ensureWorkspaceOnboardingState } from "@/lib/platform/activation/onboarding-state";
import { prisma as defaultPrisma } from "@/lib/prisma";
import {
  clearAgentEmailHeadshotAssociation,
  persistAgentEmailHeadshotAssociationIfCurrent,
} from "@/lib/tenancy/branding-assets/agent-email-headshot-association";
import { buildAgentEmailHeadshotObjectKey } from "@/lib/tenancy/branding-assets/email-headshot-storage";
import { buildAgentUserProfileObjectKey } from "@/lib/tenancy/branding-assets/keys";
import { deleteManagedAgentProfileUrlIfUnreferenced } from "@/lib/tenancy/branding-assets/managed-profile-cdn";
import { evaluateBrandingStatus } from "@/lib/tenancy/branding-assets/requirements";
import {
  BrandingStorageNotConfiguredError,
  deleteBrandingAssetObject,
  putBrandingAssetObject,
} from "@/lib/tenancy/branding-assets/storage";
import {
  validateBrandingImageBytes,
  validateEmailHeadshotBytes,
} from "@/lib/tenancy/branding-assets/validate";
import {
  getTemplate,
  resolveTemplateIdFromThemeId,
} from "@/lib/tenancy/templates";
import type { PrismaClient } from "@prisma/client";
import { randomBytes } from "node:crypto";

export type AgentUserProfilePhotoResult = {
  /** Canonical User.image URL (also returned as agentProfilePhotoUrl for API compat). */
  image: string | null;
  agentProfilePhotoUrl: string | null;
  /** True when branding.agentProfilePhotoUrl was updated in this operation. */
  syncedBrandingPortrait: boolean;
  /** primaryAgentId was null at start — website portrait left untouched. */
  primaryAgentUnset: boolean;
  /**
   * True only after the optional email-headshot sibling R2 write succeeded.
   * Never a signature preference / never a public thumbnail URL.
   */
  emailHeadshotStored: boolean;
  /**
   * True only after the durable association row was inserted/updated for this
   * upload (Phase 3D.4.1). Independent of signature preference.
   */
  emailHeadshotAssociated: boolean;
};

type PhotoDb = Pick<
  PrismaClient,
  | "workspace"
  | "workspaceMember"
  | "workspaceBranding"
  | "user"
  | "agentEmailHeadshot"
  | "$transaction"
  | "$executeRaw"
>;

function trimUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim() || null;
  return trimmed || null;
}

async function refreshBrandingStatusAfterPrimarySync(
  db: PrismaClient,
  workspaceId: string,
): Promise<void> {
  const branding = await db.workspaceBranding.findUnique({
    where: { workspaceId },
    select: {
      agentProfilePhotoUrl: true,
      logoUrl: true,
      brokerageLogoUrl: true,
      faviconUrl: true,
      themeId: true,
    },
  });
  if (!branding) return;
  const templateId = resolveTemplateIdFromThemeId(branding.themeId);
  const category = getTemplate(templateId)?.category ?? "DEFAULT";
  const status = evaluateBrandingStatus({
    category,
    assets: {
      agentProfilePhotoUrl: branding.agentProfilePhotoUrl,
      logoUrl: branding.logoUrl,
      brokerageLogoUrl: branding.brokerageLogoUrl,
      faviconUrl: branding.faviconUrl,
    },
  });
  await ensureWorkspaceOnboardingState(db, workspaceId);
  await db.workspaceOnboardingState.update({
    where: { workspaceId },
    data: { brandingStatus: status },
  });
}

async function assertActiveWorkspaceMember(
  db: PhotoDb,
  workspaceId: string,
  userId: string,
): Promise<void> {
  const member = await db.workspaceMember.findFirst({
    where: {
      workspaceId,
      userId,
      status: "ACTIVE",
      role: { in: ["OWNER", "ADMIN", "AGENT"] },
    },
    select: { userId: true },
  });
  if (!member) {
    throw new OwnerActivationError(
      "Agent not found in this Workspace.",
      "NOT_FOUND",
      404,
    );
  }
}

/** Clear a mirrored headshot URL only while this user remains primaryAgentId. */
async function clearBrandingPortraitIfStillPrimary(
  tx: { $executeRaw: PrismaClient["$executeRaw"] },
  workspaceId: string,
  userId: string,
): Promise<boolean> {
  const updated = await tx.$executeRaw`
    UPDATE "WorkspaceBranding" AS b
    SET
      "agentProfilePhotoUrl" = NULL,
      "version" = b."version" + 1,
      "updatedAt" = CURRENT_TIMESTAMP
    FROM "Workspace" AS w
    WHERE b."workspaceId" = w.id
      AND w.id = ${workspaceId}
      AND w."primaryAgentId" = ${userId}
  `;
  return Number(updated) > 0;
}

type EmailHeadshotStoreResult = {
  stored: boolean;
  associated: boolean;
};

/**
 * Phase 3D.3/3D.4.1 — optional sibling email headshot after canonical photo is durable.
 * Never throws: original upload must succeed even if thumb validation/storage/association fails.
 * Object key is derived server-side from authenticated workspace/user + upload uniqueId.
 * Association is persisted only when User.image still matches this upload
 * (short TX: User FOR UPDATE, then upsert — never spanning R2 I/O).
 */
async function tryStoreEmailHeadshotSibling(input: {
  workspaceId: string;
  userId: string;
  uniqueId: string;
  expectedCanonicalImageUrl: string;
  file: File;
  prisma: PhotoDb & PrismaClient;
}): Promise<EmailHeadshotStoreResult> {
  try {
    const buffer = await input.file.arrayBuffer();
    const validated = validateEmailHeadshotBytes(buffer);
    if ("code" in validated) {
      console.warn("[agent-profile-photo] email headshot rejected", {
        code: validated.code,
        workspaceId: input.workspaceId,
        userId: input.userId,
      });
      return { stored: false, associated: false };
    }

    const objectKey = buildAgentEmailHeadshotObjectKey({
      workspaceId: input.workspaceId,
      userId: input.userId,
      uniqueId: input.uniqueId,
    });
    if (!objectKey) {
      console.warn("[agent-profile-photo] email headshot key rejected", {
        workspaceId: input.workspaceId,
        userId: input.userId,
      });
      return { stored: false, associated: false };
    }

    await putBrandingAssetObject({
      objectKey,
      bytes: validated.bytes,
      contentType: "image/png",
    });

    const associated = await persistAgentEmailHeadshotAssociationIfCurrent({
      workspaceId: input.workspaceId,
      userId: input.userId,
      sourceUniqueId: input.uniqueId,
      emailHeadshotObjectKey: objectKey,
      expectedCanonicalImageUrl: input.expectedCanonicalImageUrl,
      prisma: input.prisma,
    });
    return { stored: true, associated };
  } catch (error) {
    console.error("[agent-profile-photo] email headshot storage failed", {
      workspaceId: input.workspaceId,
      userId: input.userId,
      error,
    });
    return { stored: false, associated: false };
  }
}

async function loadPrimaryAndBranding(
  db: PhotoDb,
  workspaceId: string,
): Promise<{
  primaryAgentId: string | null;
  branding: {
    agentProfilePhotoUrl: string | null;
    logoUrl: string | null;
    brokerageLogoUrl: string | null;
    faviconUrl: string | null;
  } | null;
}> {
  const [workspace, branding] = await Promise.all([
    db.workspace.findUnique({
      where: { id: workspaceId },
      select: { primaryAgentId: true },
    }),
    db.workspaceBranding.findUnique({
      where: { workspaceId },
      select: {
        agentProfilePhotoUrl: true,
        logoUrl: true,
        brokerageLogoUrl: true,
        faviconUrl: true,
      },
    }),
  ]);
  return {
    primaryAgentId: workspace?.primaryAgentId?.trim() || null,
    branding,
  };
}

/**
 * Upload / replace an agent's User.image.
 * Does not replace a separate website portrait.
 * Clears a mirrored headshot URL only while this user is still primary.
 *
 * Optional `emailHeadshot` (Phase 3D.3): validated 240×240 PNG stored as a
 * derived sibling after the canonical photo DB commit. Thumb failures never
 * fail the original upload. Previous email thumbs are not deleted on replace.
 */
export async function uploadAgentUserProfilePhoto(input: {
  workspaceId: string;
  userId: string;
  file: File;
  /** Optional client-generated 240×240 circular PNG; never trusted for keys/URLs. */
  emailHeadshot?: File | null;
  prisma?: PrismaClient;
}): Promise<AgentUserProfilePhotoResult> {
  const db = (input.prisma ?? defaultPrisma) as PhotoDb & PrismaClient;
  const workspaceId = input.workspaceId.trim();
  const userId = input.userId.trim();
  if (!workspaceId || !userId) {
    throw new OwnerActivationError("Workspace required", "FORBIDDEN", 403);
  }

  await assertActiveWorkspaceMember(db, workspaceId, userId);

  const buffer = await input.file.arrayBuffer();
  const validated = validateBrandingImageBytes(buffer, "agent-profile");
  if ("code" in validated) {
    throw new OwnerActivationError(
      validated.message,
      validated.code,
      400,
    );
  }

  const { primaryAgentId, branding } = await loadPrimaryAndBranding(
    db,
    workspaceId,
  );
  if (!branding) {
    throw new OwnerActivationError(
      "Workspace branding not found",
      "NOT_FOUND",
      404,
    );
  }

  const primaryAgentUnset = !primaryAgentId;

  const target = await db.user.findUnique({
    where: { id: userId },
    select: { image: true },
  });
  if (!target) {
    throw new OwnerActivationError("Agent not found.", "NOT_FOUND", 404);
  }

  const previousUserImage = trimUrl(target.image);
  const previousBrandingPhoto = trimUrl(branding.agentProfilePhotoUrl);

  const uniqueId = randomBytes(12).toString("hex");
  const objectKey = buildAgentUserProfileObjectKey({
    workspaceId,
    userId,
    uniqueId,
    ext: validated.ext,
  });

  const put = await putBrandingAssetObject({
    objectKey,
    bytes: validated.bytes,
    contentType: validated.mime,
  }).catch((error: unknown) => {
    if (error instanceof BrandingStorageNotConfiguredError) {
      throw new OwnerActivationError(
        error.message,
        error.code,
        error.status,
      );
    }
    throw error;
  });

  const nextUrl = put.publicUrl;
  const portraitPlan =
    primaryAgentId === userId
      ? headshotChangeTouchesWebsitePortrait({
          workspaceId,
          previousUserImage,
          previousBrandingPhoto,
        })
      : "preserve";
  let syncedBrandingPortrait = false;

  try {
    syncedBrandingPortrait = await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { image: nextUrl },
      });
      // Replace invalidates any prior email-headshot association for this agent.
      await clearAgentEmailHeadshotAssociation(tx, { workspaceId, userId });
      if (portraitPlan !== "clear-mirror") return false;
      return clearBrandingPortraitIfStillPrimary(tx, workspaceId, userId);
    });
  } catch (error) {
    // Compensating: drop the orphaned object we just wrote (never in DB).
    // Email headshot is never written before this point.
    await deleteBrandingAssetObject(objectKey);
    throw error;
  }

  if (syncedBrandingPortrait) {
    await refreshBrandingStatusAfterPrimarySync(db, workspaceId);
  }

  if (previousUserImage && previousUserImage !== nextUrl) {
    await deleteManagedAgentProfileUrlIfUnreferenced({
      url: previousUserImage,
      workspaceId,
      prisma: db,
      excludeUserIds: [userId],
    });
  }
  if (
    syncedBrandingPortrait &&
    previousBrandingPhoto &&
    previousBrandingPhoto !== nextUrl &&
    previousBrandingPhoto !== previousUserImage
  ) {
    await deleteManagedAgentProfileUrlIfUnreferenced({
      url: previousBrandingPhoto,
      workspaceId,
      prisma: db,
      excludeUserIds: [userId],
    });
  }

  // After canonical photo is durable: optional sibling thumb + association.
  let emailHeadshotStored = false;
  let emailHeadshotAssociated = false;
  if (input.emailHeadshot instanceof File) {
    const thumb = await tryStoreEmailHeadshotSibling({
      workspaceId,
      userId,
      uniqueId,
      expectedCanonicalImageUrl: nextUrl,
      file: input.emailHeadshot,
      prisma: db,
    });
    emailHeadshotStored = thumb.stored;
    emailHeadshotAssociated = thumb.associated;
  }

  const websitePortrait = syncedBrandingPortrait ? null : previousBrandingPhoto;

  return {
    image: nextUrl,
    agentProfilePhotoUrl: websitePortrait,
    syncedBrandingPortrait,
    primaryAgentUnset,
    emailHeadshotStored,
    emailHeadshotAssociated,
  };
}

/**
 * Clear an agent's User.image (and email-headshot association).
 *
 * A stored website portrait stays, including when it matches the removed headshot.
 * only while this user is still Workspace.primaryAgentId.
 */
export async function removeAgentUserProfilePhoto(input: {
  workspaceId: string;
  userId: string;
  prisma?: PrismaClient;
}): Promise<AgentUserProfilePhotoResult> {
  const db = (input.prisma ?? defaultPrisma) as PhotoDb & PrismaClient;
  const workspaceId = input.workspaceId.trim();
  const userId = input.userId.trim();
  if (!workspaceId || !userId) {
    throw new OwnerActivationError("Workspace required", "FORBIDDEN", 403);
  }

  await assertActiveWorkspaceMember(db, workspaceId, userId);

  const { primaryAgentId, branding } = await loadPrimaryAndBranding(
    db,
    workspaceId,
  );
  if (!branding) {
    throw new OwnerActivationError(
      "Workspace branding not found",
      "NOT_FOUND",
      404,
    );
  }

  const primaryAgentUnset = !primaryAgentId;

  const target = await db.user.findUnique({
    where: { id: userId },
    select: { image: true },
  });
  if (!target) {
    throw new OwnerActivationError("Agent not found.", "NOT_FOUND", 404);
  }

  const previousUserImage = trimUrl(target.image);
  const previousBrandingPhoto = trimUrl(branding.agentProfilePhotoUrl);
  const portraitPlan =
    primaryAgentId === userId
      ? headshotChangeTouchesWebsitePortrait({
          workspaceId,
          previousUserImage,
          previousBrandingPhoto,
        })
      : "preserve";

  const clearedBrandingPortrait = await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { image: null },
    });
    await clearAgentEmailHeadshotAssociation(tx, { workspaceId, userId });
    if (portraitPlan !== "clear-mirror") return false;
    return clearBrandingPortraitIfStillPrimary(tx, workspaceId, userId);
  });

  if (clearedBrandingPortrait) {
    await refreshBrandingStatusAfterPrimarySync(db, workspaceId);
  }

  if (previousUserImage) {
    await deleteManagedAgentProfileUrlIfUnreferenced({
      url: previousUserImage,
      workspaceId,
      prisma: db,
      excludeUserIds: [userId],
    });
  }
  if (
    clearedBrandingPortrait &&
    previousBrandingPhoto &&
    previousBrandingPhoto !== previousUserImage
  ) {
    await deleteManagedAgentProfileUrlIfUnreferenced({
      url: previousBrandingPhoto,
      workspaceId,
      prisma: db,
      excludeUserIds: [userId],
    });
  }

  return {
    image: null,
    agentProfilePhotoUrl: clearedBrandingPortrait ? null : previousBrandingPhoto,
    syncedBrandingPortrait: clearedBrandingPortrait,
    primaryAgentUnset,
    emailHeadshotStored: false,
    emailHeadshotAssociated: false,
  };
}

/**
 * Whether the actor may mutate the target member's User.image photo.
 * Self: always (when ACTIVE member). Managers: any ACTIVE member in workspace.
 */
export function canMutateAgentUserProfilePhoto(input: {
  actorUserId: string;
  targetUserId: string;
  canManageWorkspace: boolean;
}): boolean {
  if (input.actorUserId === input.targetUserId) return true;
  return input.canManageWorkspace;
}
