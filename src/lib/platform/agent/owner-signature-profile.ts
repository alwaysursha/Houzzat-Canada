import type { PrismaClient } from "@prisma/client";
import {
  composeStaffDisplayName,
  splitStaffDisplayName,
} from "@/lib/agent/admin-managed-profile";
import { ensureOwnerAgentProfile } from "@/lib/agent/ensure-owner-agent-profile";
import {
  canonicalServiceArea,
  MAX_AGENT_SERVICE_AREAS,
} from "@/lib/agent/service-areas";
import { saveAgentServiceAreas } from "@/lib/agent/service-areas-store";
import {
  evaluateProfessionalAgentProfile,
  isProfessionalJurisdictionId,
  parseProfessionalExpiry,
  type ProfessionalProfileCompletion,
} from "@/lib/agent/professional-profile";
import { parsePhoneColumnsForWrite } from "@/lib/sms/e164";
import { PlatformApiError } from "@/lib/platform/api/handler";
import {
  removeAgentUserProfilePhoto,
  uploadAgentUserProfilePhoto,
} from "@/lib/tenancy/branding-assets/agent-user-profile-photo";

export type OwnerSignatureProfile = {
  userId: string;
  role: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  bio: string;
  designation: string;
  brokerageName: string;
  jurisdiction: string;
  recoLicenseNumber: string;
  recoLicenseExpiresAt: string;
  registrationNumber: string;
  markets: string[];
  hasPhoto: boolean;
  /** Canonical User.image. The same URL the website, CRM, and mobile app read. */
  photoUrl: string | null;
  hasAgentProfile: boolean;
  completion: ProfessionalProfileCompletion;
};

const BIO_MAX = 4000;
const NAME_MAX = 80;

export type PreparedOwnerProfilePatch = {
  firstName?: string;
  lastName?: string;
  bio?: string | null;
  designation?: string | null;
  brokerageName?: string | null;
  phone?: { phone: string; phoneE164: string } | null;
  jurisdiction?: string | null;
  registrationNumber?: string | null;
  recoLicenseNumber?: string | null;
  recoLicenseExpiresAt?: Date | null;
  clearReco?: boolean;
  markets?: string[];
};

export function ownerProfileChangedFieldNames(raw: unknown): string[] {
  if (!raw || typeof raw !== "object") return [];
  const body = raw as Record<string, unknown>;
  const keys = [
    "firstName",
    "lastName",
    "bio",
    "designation",
    "brokerageName",
    "phone",
    "jurisdiction",
    "registrationNumber",
    "recoLicenseNumber",
    "recoLicenseExpiresAt",
    "markets",
  ] as const;
  return keys.filter((key) => key in body);
}

function optionalText(
  value: unknown,
  label: string,
  max: number,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (typeof value !== "string") return { ok: false, error: `${label} must be text.` };
  const trimmed = value.trim();
  if (trimmed.length > max) return { ok: false, error: `${label} is too long.` };
  return { ok: true, value: trimmed || null };
}

export function parseOwnerProfilePreparation(
  raw: unknown,
): { ok: true; patch: PreparedOwnerProfilePatch } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Invalid payload." };
  const body = raw as Record<string, unknown>;
  const patch: PreparedOwnerProfilePatch = {};

  if ("firstName" in body || "lastName" in body) {
    if (typeof body.firstName !== "string" || typeof body.lastName !== "string") {
      return { ok: false, error: "First and last name must be sent together." };
    }
    const firstName = body.firstName.trim();
    const lastName = body.lastName.trim();
    if (firstName.length > NAME_MAX || lastName.length > NAME_MAX) {
      return { ok: false, error: "Name is too long." };
    }
    patch.firstName = firstName;
    patch.lastName = lastName;
  }

  if ("bio" in body) {
    const bio = optionalText(body.bio, "Biography", BIO_MAX);
    if (!bio.ok) return bio;
    patch.bio = bio.value;
  }

  if ("designation" in body) {
    const designation = optionalText(body.designation, "Designation", NAME_MAX);
    if (!designation.ok) return designation;
    patch.designation = designation.value;
  }

  if ("brokerageName" in body) {
    const brokerageName = optionalText(body.brokerageName, "Brokerage", 160);
    if (!brokerageName.ok) return brokerageName;
    patch.brokerageName = brokerageName.value;
  }

  if ("phone" in body) {
    if (typeof body.phone !== "string") return { ok: false, error: "Enter a valid cell phone number." };
    if (!body.phone.trim()) {
      patch.phone = null;
    } else {
      const parsed = parsePhoneColumnsForWrite(body.phone);
      if (!parsed.ok || !parsed.columns.phone || !parsed.columns.phoneE164) {
        return { ok: false, error: parsed.ok ? "Enter a valid cell phone number." : parsed.error };
      }
      patch.phone = { phone: parsed.columns.phone, phoneE164: parsed.columns.phoneE164 };
    }
  }

  if ("jurisdiction" in body) {
    if (typeof body.jurisdiction !== "string") {
      return { ok: false, error: "Choose a licensing jurisdiction." };
    }
    const jurisdiction = body.jurisdiction.trim();
    if (jurisdiction && !isProfessionalJurisdictionId(jurisdiction)) {
      return { ok: false, error: "Choose a licensing jurisdiction." };
    }
    patch.jurisdiction = jurisdiction || null;
  }

  if ("registrationNumber" in body) {
    const registrationNumber = optionalText(body.registrationNumber, "Registration number", 40);
    if (!registrationNumber.ok) return registrationNumber;
    patch.registrationNumber = registrationNumber.value;
  }

  const hasRecoNumber = "recoLicenseNumber" in body;
  const hasRecoExpiry = "recoLicenseExpiresAt" in body;
  if (hasRecoNumber || hasRecoExpiry) {
    const recoNumber = typeof body.recoLicenseNumber === "string" ? body.recoLicenseNumber.trim() : "";
    const recoExpiry = typeof body.recoLicenseExpiresAt === "string" ? body.recoLicenseExpiresAt.trim() : "";
    if ((hasRecoNumber && typeof body.recoLicenseNumber !== "string") || (hasRecoExpiry && typeof body.recoLicenseExpiresAt !== "string")) {
      return { ok: false, error: "Enter a valid registration expiry date." };
    }
    if (recoNumber.length > 40) return { ok: false, error: "RECO registration number is too long." };
    if (!recoNumber && !recoExpiry) {
      patch.clearReco = true;
    } else {
      if (recoExpiry && !parseProfessionalExpiry(recoExpiry)) {
        return { ok: false, error: "Enter a valid registration expiry date." };
      }
      const expiry = parseProfessionalExpiry(recoExpiry);
      if (recoNumber) patch.recoLicenseNumber = recoNumber;
      if (expiry) patch.recoLicenseExpiresAt = new Date(`${expiry}T12:00:00.000Z`);
    }
  }

  if ("markets" in body) {
    if (!Array.isArray(body.markets)) return { ok: false, error: "Service areas must be a list." };
    const markets: string[] = [];
    const seen = new Set<string>();
    for (const item of body.markets) {
      if (typeof item !== "string") return { ok: false, error: "Service areas must be text." };
      const trimmed = item.trim();
      if (!trimmed) continue;
      const label = canonicalServiceArea(trimmed);
      if (!label) return { ok: false, error: `Unknown service area: ${trimmed}` };
      if (seen.has(label)) continue;
      seen.add(label);
      markets.push(label);
      if (markets.length > MAX_AGENT_SERVICE_AREAS) {
        return { ok: false, error: `Choose at most ${MAX_AGENT_SERVICE_AREAS} service areas.` };
      }
    }
    patch.markets = markets;
  }

  return { ok: true, patch };
}

async function resolveOwnerAgent(
  db: PrismaClient,
  workspaceId: string,
) {
  const workspace = await db.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      primaryAgentId: true,
      professionalIdentity: {
        select: { brokerageRegisteredName: true, agentDesignation: true },
      },
    },
  });
  if (!workspace) {
    throw new PlatformApiError("Workspace not found.", 404, "WORKSPACE_NOT_FOUND");
  }
  const owners = await db.workspaceMember.findMany({
    where: { workspaceId, role: "OWNER", status: "ACTIVE" },
    select: {
      role: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          image: true,
          agentProfile: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              bio: true,
              designation: true,
              active: true,
              markets: true,
              registrationJurisdiction: true,
              registrationNumber: true,
              recoLicenseNumber: true,
              recoLicenseExpiresAt: true,
            },
          },
        },
      },
    },
  });
  const primaryOwner = owners.find((member) => member.user.id === workspace.primaryAgentId);
  const target = primaryOwner ?? (owners.length === 1 ? owners[0] : null);
  if (!target) {
    throw new PlatformApiError(
      owners.length === 0
        ? "This workspace has no active owner."
        : "Choose the primary agent before editing an owner profile.",
      409,
      "OWNER_PROFILE_AMBIGUOUS",
    );
  }
  return { workspace, target };
}

function toView(
  target: Awaited<ReturnType<typeof resolveOwnerAgent>>["target"],
  brokerageName: string,
  publicDesignation: string,
  isPrimary: boolean,
): OwnerSignatureProfile {
  const names = splitStaffDisplayName(target.user.name);
  const profile = target.user.agentProfile;
  const firstName =
    profile?.firstName != null ? profile.firstName.trim() : names.firstName;
  const lastName =
    profile?.lastName != null ? profile.lastName.trim() : names.lastName;
  const designation = profile?.designation?.trim() || (isPrimary ? publicDesignation : "");
  const expiry = profile?.recoLicenseExpiresAt
    ? profile.recoLicenseExpiresAt.toISOString().slice(0, 10)
    : "";
  const completion = evaluateProfessionalAgentProfile({
    firstName,
    lastName,
    email: target.user.email,
    phone: target.user.phone,
    designation,
    brokerageName,
    jurisdiction: profile?.registrationJurisdiction ?? null,
    recoLicenseNumber: profile?.recoLicenseNumber ?? null,
    recoLicenseExpiresAt: expiry,
    registrationNumber: profile?.registrationNumber ?? null,
  });
  return {
    userId: target.user.id,
    role: target.role,
    name: target.user.name?.trim() || composeStaffDisplayName(firstName, lastName),
    firstName,
    lastName,
    email: target.user.email?.trim() || "",
    phone: target.user.phone?.trim() || "",
    bio: profile?.bio?.trim() || "",
    designation,
    brokerageName,
    jurisdiction: profile?.registrationJurisdiction?.trim() || "",
    recoLicenseNumber: profile?.recoLicenseNumber?.trim() || "",
    recoLicenseExpiresAt: expiry,
    registrationNumber: profile?.registrationNumber?.trim() || "",
    markets: profile?.markets ?? [],
    hasPhoto: Boolean(target.user.image?.trim()),
    photoUrl: target.user.image?.trim() || null,
    hasAgentProfile: Boolean(profile?.active),
    completion,
  };
}

export async function inspectOwnerSignatureProfile(
  db: PrismaClient,
  workspaceId: string,
): Promise<OwnerSignatureProfile> {
  const { workspace, target } = await resolveOwnerAgent(db, workspaceId);
  return toView(
    target,
    workspace.professionalIdentity?.brokerageRegisteredName?.trim() || "",
    workspace.professionalIdentity?.agentDesignation?.trim() || "",
    workspace.primaryAgentId === target.user.id,
  );
}

export async function updateOwnerSignatureProfile(
  db: PrismaClient,
  workspaceId: string,
  raw: unknown,
): Promise<OwnerSignatureProfile> {
  const parsed = parseOwnerProfilePreparation(raw);
  if (!parsed.ok) {
    throw new PlatformApiError(parsed.error, 400, "INVALID_PROFILE");
  }
  const patch = parsed.patch;
  const { workspace, target } = await resolveOwnerAgent(db, workspaceId);
  await ensureOwnerAgentProfile(db, { workspaceId, userId: target.user.id });
  const userId = target.user.id;
  const isPrimary = workspace.primaryAgentId === userId;

  if (patch.firstName !== undefined && patch.lastName !== undefined) {
    const displayName = composeStaffDisplayName(patch.firstName, patch.lastName);
    await db.user.update({
      where: { id: userId },
      data: { name: displayName || null },
    });
    await db.agentProfile.updateMany({
      where: { userId },
      data: { firstName: patch.firstName || null, lastName: patch.lastName || null },
    });
  }

  if (patch.bio !== undefined) {
    await db.agentProfile.updateMany({
      where: { userId },
      data: { bio: patch.bio },
    });
  }

  if (patch.designation !== undefined) {
    await db.agentProfile.updateMany({
      where: { userId },
      data: { designation: patch.designation },
    });
  }

  if (patch.phone !== undefined) {
    await db.user.update({
      where: { id: userId },
      data: {
        phone: patch.phone?.phone ?? null,
        phoneE164: patch.phone?.phoneE164 ?? null,
      },
    });
    await db.agentProfile.updateMany({
      where: { userId },
      data: { phone: patch.phone?.phone ?? null },
    });
  }

  if (patch.jurisdiction !== undefined) {
    await db.agentProfile.updateMany({
      where: { userId },
      data: { registrationJurisdiction: patch.jurisdiction },
    });
  }

  if (patch.registrationNumber !== undefined) {
    await db.agentProfile.updateMany({
      where: { userId },
      data: { registrationNumber: patch.registrationNumber },
    });
  }

  if (patch.clearReco) {
    await db.agentProfile.updateMany({
      where: { userId },
      data: { recoLicenseNumber: null, recoLicenseExpiresAt: null },
    });
  } else if (patch.recoLicenseNumber || patch.recoLicenseExpiresAt) {
    await db.agentProfile.updateMany({
      where: { userId },
      data: {
        ...(patch.recoLicenseNumber ? { recoLicenseNumber: patch.recoLicenseNumber } : {}),
        ...(patch.recoLicenseExpiresAt ? { recoLicenseExpiresAt: patch.recoLicenseExpiresAt } : {}),
      },
    });
  }

  if (patch.markets) {
    await saveAgentServiceAreas(db, userId, patch.markets);
  }

  if (isPrimary) {
    const professional: {
      agentRegisteredName?: string | null;
      agentDesignation?: string | null;
      agentCellPhone?: string | null;
      brokerageRegisteredName?: string | null;
    } = {};
    if (patch.firstName !== undefined && patch.lastName !== undefined) {
      professional.agentRegisteredName =
        composeStaffDisplayName(patch.firstName, patch.lastName) || null;
    }
    if (patch.designation !== undefined) professional.agentDesignation = patch.designation;
    if (patch.phone !== undefined) professional.agentCellPhone = patch.phone?.phone ?? null;
    if (patch.brokerageName !== undefined) {
      professional.brokerageRegisteredName = patch.brokerageName;
    }
    if (Object.keys(professional).length > 0) {
      await db.workspaceProfessionalIdentity.upsert({
        where: { workspaceId },
        create: { workspaceId, ...professional },
        update: professional,
      });
    }
  }

  return inspectOwnerSignatureProfile(db, workspaceId);
}

/**
 * Replace the workspace owner's canonical portrait.
 * Master Admin only. Does not send mail and does not accept a client-chosen user id.
 */
export async function replaceOwnerSignaturePhoto(
  db: PrismaClient,
  workspaceId: string,
  file: File,
  emailHeadshot: File | null,
) {
  const { target } = await resolveOwnerAgent(db, workspaceId);
  const saved = await uploadAgentUserProfilePhoto({
    workspaceId,
    userId: target.user.id,
    file,
    emailHeadshot,
    prisma: db,
  });
  const profile = await inspectOwnerSignatureProfile(db, workspaceId);
  return {
    profile,
    photoUrl: saved.image,
    syncedBrandingPortrait: saved.syncedBrandingPortrait,
  };
}

/** Remove the workspace owner's canonical portrait. Does not send mail. */
export async function clearOwnerSignaturePhoto(
  db: PrismaClient,
  workspaceId: string,
) {
  const { target } = await resolveOwnerAgent(db, workspaceId);
  const saved = await removeAgentUserProfilePhoto({
    workspaceId,
    userId: target.user.id,
    prisma: db,
  });
  const profile = await inspectOwnerSignatureProfile(db, workspaceId);
  return {
    profile,
    photoUrl: saved.image,
    syncedBrandingPortrait: saved.syncedBrandingPortrait,
  };
}
