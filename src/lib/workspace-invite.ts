/**
 * Stage 3I — WorkspaceInvite lifecycle (create / accept / preview / cancel / resend).
 * Token is cryptographically random; authority comes from token + server lookup only.
 */
import type { WorkspaceInviteStatus, WorkspaceMemberRole, WorkspaceMemberStatus } from "@prisma/client";
import type { AgentOrgContext } from "@/lib/agent";
import {
  composeStaffDisplayName,
  inviteSnapshotFromProfile,
  profileFromInviteSnapshot,
  recoExpiryToInputValue,
  type ParsedAdminManagedAgentProfile,
} from "@/lib/agent/admin-managed-profile";
import { parseProfessionalOnboarding } from "@/lib/agent/professional-profile";
import {
  createAgentAccountFromInvite,
  provisionPasswordlessAgentFromInvite,
} from "@/lib/auth/invite-account";
import { SITE_URL } from "@/lib/constants";
import { highOctaneEmailChromeForWorkspace } from "@/lib/email/high-octane/chrome-for-workspace";
import { sendRenderedEmail } from "@/lib/email/send";
import { renderTeamInviteEmail } from "@/lib/email/templates";
import { resolveCanonicalPublicOrigin } from "@/lib/tenancy/canonical-public-origin";
import {
  assertWorkspaceInviteAcceptanceWithinSeatLimit,
  assertWorkspaceSeatAvailableForInvite,
  memberStatusConsumesSeat,
  WorkspaceSeatError,
} from "@/lib/platform/seats";
import { prisma } from "@/lib/prisma";
import { reconcileUserPlatformStaffState } from "@/lib/reconcile-user-platform-staff";
import { resolveWorkspaceBrand } from "@/lib/tenancy/resolve-workspace-brand";
import bcrypt from "bcryptjs";
import {
  createWorkspaceInviteRawToken,
  hashWorkspaceInviteToken,
} from "@/lib/workspace-invite-token";
import {
  workspaceAdminCanInviteRole,
  workspaceTeamCanManage,
} from "@/lib/workspace-team";

export { createWorkspaceInviteToken } from "@/lib/workspace-invite-token";

export const WORKSPACE_INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * An existing account already holds the prepared profile.
 * Acceptance sets the password and membership only.
 * A new account is seeded once, at creation, from the invitation snapshot.
 * Acceptance never copies that snapshot back over current or cleared fields.
 */
export function inviteAcceptanceProfileAction(
  accountAlreadyExists: boolean,
): "keep-prepared-profile" | "seed-new-account" {
  if (accountAlreadyExists) return "keep-prepared-profile";
  return "seed-new-account";
}

async function findWorkspaceInviteByRawToken(rawToken: string) {
  const tokenHash = hashWorkspaceInviteToken(rawToken);
  return prisma.workspaceInvite.findUnique({
    where: { token: tokenHash },
    include: {
      workspace: { select: { id: true, name: true, status: true } },
    },
  });
}

export type WorkspaceInvitePreview = {
  kind: "workspace";
  email: string;
  role: WorkspaceMemberRole;
  /** Alias for TeamInviteClient (org invite UI). */
  orgName: string;
  workspaceName: string;
  workspaceIdPrefix: string;
  invitedByName: string | null;
  expiresAt: string;
  status: WorkspaceInviteStatus;
  accepted: boolean;
  expired: boolean;
  cancelled: boolean;
  accountExists: boolean;
  /** Existing staff user with null password — accept with password form. */
  needsPasswordActivation: boolean;
  /** Admin already captured professional/contact fields — Agent does not re-enter them. */
  profilePrefilled: boolean;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  recoLicenseNumber: string | null;
  recoLicenseExpiresAt: string | null;
  convertsConsumerAccount: boolean;
  consumerLabels: Array<"buyer" | "seller">;
};

async function sendWorkspaceInviteEmail(input: {
  to: string;
  workspaceId: string;
  workspaceName: string;
  role: string;
  token: string;
  invitedByName: string | null;
  expiresAt: Date;
  alreadyMember?: boolean;
  convertsConsumerAccount?: boolean;
  consumerLabels?: Array<"buyer" | "seller">;
}) {
  const brand = await resolveWorkspaceBrand(input.workspaceId);
  const tenantDisplayName = brand.displayName?.trim() || input.workspaceName;
  const logoRaw = brand.logoUrl?.trim() || null;
  const tenantLogoUrl =
    logoRaw && /^https?:\/\//i.test(logoRaw)
      ? logoRaw
      : logoRaw?.startsWith("/")
        ? `${SITE_URL.replace(/\/$/, "")}${logoRaw}`
        : null;

  const fallbackHost = (() => {
    try {
      return new URL(SITE_URL).hostname;
    } catch {
      return "houzzatpro.com";
    }
  })();
  const origin = await resolveCanonicalPublicOrigin(
    input.workspaceId,
    fallbackHost,
  ).catch(() => SITE_URL);
  const royal = await highOctaneEmailChromeForWorkspace(
    input.workspaceId,
    origin,
  ).catch(() => null);
  const rendered = renderTeamInviteEmail({
    orgName: input.workspaceName,
    tenantDisplayName,
    tenantLogoUrl: royal?.brandLogoUrl || tenantLogoUrl,
    tenantPrimaryColor: royal ? "#C8A66A" : brand.colors.primary,
    emailPresentation: royal?.presentation,
    brandWebsiteUrl: royal?.brandWebsiteUrl,
    role: input.role,
    inviteUrl: `${SITE_URL}/auth/invite/${input.token}`,
    invitedByName: input.invitedByName,
    alreadyMember: input.alreadyMember,
    convertsConsumerAccount: input.convertsConsumerAccount,
    consumerLabels: input.consumerLabels,
    expiresAt: input.expiresAt,
  });
  return sendRenderedEmail({
    to: input.to,
    rendered,
    stream: "notify",
  });
}

export async function loadWorkspaceInvitePreview(
  token: string,
): Promise<WorkspaceInvitePreview | null> {
  const invite = await findWorkspaceInviteByRawToken(token);
  if (!invite) return null;

  if (
    invite.status === "PENDING" &&
    invite.expiresAt.getTime() < Date.now()
  ) {
    await prisma.workspaceInvite
      .update({
        where: { id: invite.id },
        data: { status: "EXPIRED" },
      })
      .catch(() => undefined);
    invite.status = "EXPIRED";
  }

  const invitedBy = invite.invitedById
    ? await prisma.user.findFirst({
        where: { id: invite.invitedById },
        select: { name: true, email: true },
      })
    : null;

  const existing = await prisma.user.findFirst({
    where: { email: invite.email, workspaceId: invite.workspaceId },
    select: {
      id: true,
      role: true,
      password: true,
      isBuyer: true,
      isSeller: true,
    },
  });

  const consumerLabels: Array<"buyer" | "seller"> = [];
  if (existing) {
    if (existing.isBuyer || existing.role === "BUYER") consumerLabels.push("buyer");
    if (existing.isSeller) consumerLabels.push("seller");
  }

  const needsPasswordActivation = Boolean(
    existing &&
      !existing.password &&
      (existing.role === "AGENT" || existing.role === "ADMIN"),
  );

  return {
    kind: "workspace",
    email: invite.email,
    role: invite.role,
    orgName: invite.workspace.name,
    workspaceName: invite.workspace.name,
    workspaceIdPrefix: invite.workspace.id.slice(0, 8),
    invitedByName: invitedBy?.name?.trim() || invitedBy?.email || null,
    expiresAt: invite.expiresAt.toISOString(),
    status: invite.status,
    accepted: invite.status === "ACCEPTED" || Boolean(invite.acceptedAt),
    expired:
      invite.status === "EXPIRED" || invite.expiresAt.getTime() < Date.now(),
    cancelled: invite.status === "CANCELLED",
    accountExists: Boolean(existing),
    needsPasswordActivation,
    profilePrefilled: Boolean(invite.firstName && invite.lastName),
    firstName: invite.firstName ?? null,
    lastName: invite.lastName ?? null,
    phone: invite.phone ?? null,
    recoLicenseNumber: invite.recoLicenseNumber ?? null,
    recoLicenseExpiresAt: recoExpiryToInputValue(invite.recoLicenseExpiresAt),
    convertsConsumerAccount: consumerLabels.length > 0,
    consumerLabels,
  };
}

export async function createWorkspaceInvite(input: {
  ctx: AgentOrgContext;
  email: string;
  role: WorkspaceMemberRole;
  profile?: unknown;
}): Promise<
  | {
      ok: true;
      invite: { id: string; email: string; role: WorkspaceMemberRole };
      alreadyMember: boolean;
      convertsConsumerAccount: boolean;
      emailStatus: string;
    }
  | { ok: false; error: string; status?: number }
> {
  if (!input.ctx.workspaceId) {
    return { ok: false, error: "Workspace required.", status: 403 };
  }
  if (!workspaceTeamCanManage(input.ctx)) {
    return { ok: false, error: "Forbidden.", status: 403 };
  }
  if (!workspaceAdminCanInviteRole(input.ctx.workspaceRole, input.role)) {
    return { ok: false, error: "You can’t invite that role.", status: 403 };
  }
  if (input.role === "OWNER") {
    return {
      ok: false,
      error: "Cannot invite OWNER. Provision ownership separately.",
      status: 400,
    };
  }

  const workspace = await prisma.workspace.findUnique({
    where: { id: input.ctx.workspaceId },
    select: { id: true, name: true, status: true },
  });
  if (!workspace || workspace.status !== "ACTIVE") {
    return { ok: false, error: "Workspace is not active.", status: 403 };
  }

  const email = normalizeEmail(input.email);
  const existingPending = await prisma.workspaceInvite.findFirst({
    where: {
      workspaceId: workspace.id,
      email,
      status: "PENDING",
      expiresAt: { gt: new Date() },
    },
  });
  if (existingPending) {
    return {
      ok: false,
      error: "A pending invite already exists for this email.",
      status: 400,
    };
  }

  if (input.profile === undefined) {
    return {
      ok: false,
      error: "A complete professional profile is required to invite an agent.",
      status: 400,
    };
  }
  const brokerage = await prisma.workspaceProfessionalIdentity.findUnique({
    where: { workspaceId: workspace.id },
    select: { brokerageRegisteredName: true },
  });
  const parsed = parseProfessionalOnboarding(
    input.profile,
    brokerage?.brokerageRegisteredName ?? null,
  );
  if (!parsed.ok) return { ok: false, error: parsed.error, status: 400 };
  if (parsed.data.email !== email) {
    return { ok: false, error: "Email does not match the invite.", status: 400 };
  }
  const parsedProfile: ParsedAdminManagedAgentProfile = {
    firstName: parsed.data.firstName,
    lastName: parsed.data.lastName,
    displayName: parsed.data.displayName,
    email: parsed.data.email,
    phone: parsed.data.phone,
    phoneE164: parsed.data.phoneE164,
    phoneColumns: {
      phone: parsed.data.phone,
      phoneE164: parsed.data.phoneE164,
    },
    recoLicenseNumber: parsed.data.recoLicenseNumber ?? "",
    recoLicenseExpiresAt: parsed.data.recoLicenseExpiresAt,
    recoLicenseExpiresAtInput: parsed.data.recoLicenseExpiresAt
      ? recoExpiryToInputValue(parsed.data.recoLicenseExpiresAt)
      : "",
    designation: parsed.data.designation,
    registrationJurisdiction: parsed.data.registrationJurisdiction,
    registrationNumber: parsed.data.registrationNumber,
  };

  // Phase 3: never resolve invitees by global email — same workspace only.
  const existingUser = await prisma.user.findFirst({
    where: { email, workspaceId: workspace.id },
    select: {
      id: true,
      role: true,
      password: true,
      disabledAt: true,
      isBuyer: true,
      isSeller: true,
    },
  });
  if (existingUser?.disabledAt) {
    return { ok: false, error: "That account is disabled.", status: 400 };
  }

  let existingMembershipStatus: WorkspaceMemberStatus | null = null;
  if (existingUser) {
    const already = await prisma.workspaceMember.findFirst({
      where: { workspaceId: workspace.id, userId: existingUser.id },
      select: { status: true },
    });
    if (already?.status === "ACTIVE") {
      return {
        ok: false,
        error: "That user is already an ACTIVE member of this Workspace.",
        status: 400,
      };
    }
    existingMembershipStatus = already?.status ?? null;
  }

  if (!memberStatusConsumesSeat(existingMembershipStatus)) {
    try {
      await assertWorkspaceSeatAvailableForInvite(workspace.id);
    } catch (error) {
      if (error instanceof WorkspaceSeatError) {
        return { ok: false, error: error.message, status: error.status };
      }
      throw error;
    }
  }

  const expiresAt = new Date(Date.now() + WORKSPACE_INVITE_TTL_MS);
  const rawToken = createWorkspaceInviteRawToken();
  const tokenHash = hashWorkspaceInviteToken(rawToken);
  const snapshot = {
    ...inviteSnapshotFromProfile(parsedProfile),
    designation: parsedProfile.designation ?? null,
    registrationJurisdiction: parsedProfile.registrationJurisdiction ?? null,
    registrationNumber: parsedProfile.registrationNumber ?? null,
  };

  const invite = await prisma.workspaceInvite.create({
    data: {
      workspaceId: workspace.id,
      email,
      role: input.role,
      token: tokenHash,
      invitedById: input.ctx.user.id,
      status: "PENDING",
      expiresAt,
      ...snapshot,
    },
  });

  const isExistingStaff =
    existingUser &&
    (existingUser.role === "AGENT" || existingUser.role === "ADMIN");
  const existingStaffHasPassword = Boolean(existingUser?.password);

  // Existing staff with a usable login: activate membership immediately.
  // Passwordless / newly provisioned Agents stay PENDING until they set a password.
  // An existing staff profile is not rewritten from the invitation form.
  let alreadyMember = false;
  if (isExistingStaff && existingStaffHasPassword && existingUser) {
    await prisma.workspaceMember.upsert({
      where: {
        workspaceId_userId: {
          workspaceId: workspace.id,
          userId: existingUser.id,
        },
      },
      create: {
        workspaceId: workspace.id,
        userId: existingUser.id,
        role: input.role,
        status: "ACTIVE",
        invitedById: input.ctx.user.id,
        joinedAt: new Date(),
      },
      update: {
        role: input.role,
        status: "ACTIVE",
        joinedAt: new Date(),
      },
    });
    await reconcileUserPlatformStaffState(existingUser.id);
    await prisma.workspaceInvite.update({
      where: { id: invite.id },
      data: { status: "ACCEPTED", acceptedAt: new Date() },
    });
    alreadyMember = true;
  } else if (
    !isExistingStaff &&
    !existingUser &&
    parsedProfile &&
    inviteAcceptanceProfileAction(false) === "seed-new-account"
  ) {
    await provisionPasswordlessAgentFromInvite(prisma, {
      email,
      profile: parsedProfile,
      workspaceId: workspace.id,
    });
  }

  const consumerLabels: Array<"buyer" | "seller"> = [];
  if (existingUser && !alreadyMember) {
    if (existingUser.isBuyer || existingUser.role === "BUYER") {
      consumerLabels.push("buyer");
    }
    if (existingUser.isSeller) consumerLabels.push("seller");
  }

  const sendResult = await sendWorkspaceInviteEmail({
    to: email,
    workspaceId: workspace.id,
    workspaceName: workspace.name,
    role: input.role,
    token: rawToken,
    invitedByName: input.ctx.user.name || input.ctx.user.email,
    alreadyMember,
    convertsConsumerAccount: consumerLabels.length > 0,
    consumerLabels,
    expiresAt,
  });
  if (!sendResult.ok) {
    console.error("[workspace-invite] email failed", email, sendResult.error);
  }

  return {
    ok: true,
    invite: {
      id: invite.id,
      email: invite.email,
      role: invite.role,
    },
    alreadyMember,
    convertsConsumerAccount: consumerLabels.length > 0,
    emailStatus: sendResult.status,
  };
}

export async function resendWorkspaceInvite(
  ctx: AgentOrgContext,
  inviteId: string,
): Promise<
  | { ok: true; emailStatus: string }
  | { ok: false; error: string; status?: number }
> {
  if (!ctx.workspaceId || !workspaceTeamCanManage(ctx)) {
    return { ok: false, error: "Forbidden.", status: 403 };
  }

  const invite = await prisma.workspaceInvite.findFirst({
    where: { id: inviteId, workspaceId: ctx.workspaceId },
    include: { workspace: { select: { name: true, status: true } } },
  });
  if (!invite) return { ok: false, error: "Invite not found.", status: 404 };
  if (invite.status !== "PENDING") {
    return { ok: false, error: "Invite is no longer pending.", status: 400 };
  }
  if (invite.workspace.status !== "ACTIVE") {
    return { ok: false, error: "Workspace is not active.", status: 403 };
  }

  const expiresAt = new Date(Date.now() + WORKSPACE_INVITE_TTL_MS);
  const rawToken = createWorkspaceInviteRawToken();
  const tokenHash = hashWorkspaceInviteToken(rawToken);
  await prisma.workspaceInvite.update({
    where: { id: invite.id },
    data: { expiresAt, token: tokenHash },
  });

  const existing = await prisma.user.findFirst({
    where: { email: invite.email, workspaceId: invite.workspaceId },
    select: { role: true, isBuyer: true, isSeller: true },
  });
  const consumerLabels: Array<"buyer" | "seller"> = [];
  if (existing) {
    if (existing.isBuyer || existing.role === "BUYER") consumerLabels.push("buyer");
    if (existing.isSeller) consumerLabels.push("seller");
  }

  const sendResult = await sendWorkspaceInviteEmail({
    to: invite.email,
    workspaceId: invite.workspaceId,
    workspaceName: invite.workspace.name,
    role: invite.role,
    token: rawToken,
    invitedByName: ctx.user.name || ctx.user.email,
    convertsConsumerAccount: consumerLabels.length > 0,
    consumerLabels,
    expiresAt,
  });
  if (!sendResult.ok) {
    return { ok: false, error: "Could not resend invite email.", status: 502 };
  }
  return { ok: true, emailStatus: sendResult.status };
}

export async function cancelWorkspaceInvite(
  ctx: AgentOrgContext,
  inviteId: string,
): Promise<{ ok: true } | { ok: false; error: string; status?: number }> {
  if (!ctx.workspaceId || !workspaceTeamCanManage(ctx)) {
    return { ok: false, error: "Forbidden.", status: 403 };
  }
  const invite = await prisma.workspaceInvite.findFirst({
    where: { id: inviteId, workspaceId: ctx.workspaceId },
  });
  if (!invite) return { ok: false, error: "Invite not found.", status: 404 };
  if (invite.status !== "PENDING") {
    return { ok: false, error: "Invite is no longer pending.", status: 400 };
  }
  await prisma.workspaceInvite.update({
    where: { id: invite.id },
    data: { status: "CANCELLED" },
  });
  return { ok: true };
}

export async function acceptWorkspaceInvite(input: {
  token: string;
  actingUserId?: string | null;
  name?: string;
  password?: string;
}): Promise<
  | {
      ok: true;
      userId: string;
      workspaceId: string;
      createdAccount: boolean;
      convertedConsumer: boolean;
      secondMembership: boolean;
    }
  | { ok: false; error: string; code?: "NEED_SIGN_IN" | "WRONG_ACCOUNT" }
> {
  const invite = await findWorkspaceInviteByRawToken(input.token);

  if (!invite) return { ok: false, error: "Invite not found." };
  if (invite.status === "CANCELLED") {
    return { ok: false, error: "This invite was cancelled." };
  }
  if (invite.status === "ACCEPTED" || invite.acceptedAt) {
    return { ok: false, error: "This invite was already accepted." };
  }
  if (
    invite.status === "EXPIRED" ||
    invite.expiresAt.getTime() < Date.now()
  ) {
    if (invite.status === "PENDING") {
      await prisma.workspaceInvite
        .update({
          where: { id: invite.id },
          data: { status: "EXPIRED" },
        })
        .catch(() => undefined);
    }
    return { ok: false, error: "This invite has expired." };
  }
  if (invite.workspace.status !== "ACTIVE") {
    return { ok: false, error: "This Workspace is not accepting members." };
  }

  const inviteEmail = normalizeEmail(invite.email);

  const existing = await prisma.user.findFirst({
    where: { email: inviteEmail, workspaceId: invite.workspaceId },
    select: {
      id: true,
      email: true,
      role: true,
      password: true,
      disabledAt: true,
      isBuyer: true,
      isSeller: true,
    },
  });

  if (existing?.disabledAt) {
    return { ok: false, error: "This account is disabled." };
  }

  const existingMembership = existing
    ? await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: invite.workspaceId,
            userId: existing.id,
          },
        },
        select: { status: true },
      })
    : null;
  try {
    await assertWorkspaceInviteAcceptanceWithinSeatLimit({
      workspaceId: invite.workspaceId,
      inviteStatus: invite.status,
      inviteExpiresAt: invite.expiresAt,
      existingMemberStatus: existingMembership?.status ?? null,
    });
  } catch (error) {
    if (error instanceof WorkspaceSeatError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }

  const password = input.password ?? "";
  const adminProvisioned = Boolean(invite.firstName && invite.lastName);
  const canActivatePasswordlessExisting = Boolean(
    existing &&
      !existing.password &&
      password.length >= 8 &&
      !input.actingUserId &&
      (existing.role === "AGENT" ||
        existing.role === "ADMIN" ||
        adminProvisioned),
  );

  // Invite role must never grant OWNER via *new* account accept.
  // Passwordless activation of an existing ACTIVE OWNER seat is allowed.
  if (invite.role === "OWNER" && !canActivatePasswordlessExisting) {
    return { ok: false, error: "Invalid invite role." };
  }

  if (canActivatePasswordlessExisting && existing) {
    const hashed = await bcrypt.hash(password, 10);
    await prisma.user.update({
      where: { id: existing.id },
      data: { password: hashed, emailVerified: new Date() },
    });

    const priorMembership = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId: invite.workspaceId,
          userId: existing.id,
        },
      },
      select: { role: true, status: true },
    });
    const memberRole =
      priorMembership?.status === "ACTIVE"
        ? priorMembership.role
        : invite.role;

    const priorMemberships = await prisma.workspaceMember.count({
      where: { userId: existing.id, status: "ACTIVE" },
    });

    await prisma.workspaceMember.upsert({
      where: {
        workspaceId_userId: {
          workspaceId: invite.workspaceId,
          userId: existing.id,
        },
      },
      create: {
        workspaceId: invite.workspaceId,
        userId: existing.id,
        role: memberRole,
        status: "ACTIVE",
        invitedById: invite.invitedById,
        joinedAt: new Date(),
      },
      update: {
        role: memberRole,
        status: "ACTIVE",
        joinedAt: new Date(),
      },
    });
    await reconcileUserPlatformStaffState(existing.id);
    await prisma.workspaceInvite.update({
      where: { id: invite.id },
      data: { status: "ACCEPTED", acceptedAt: new Date() },
    });

    return {
      ok: true,
      userId: existing.id,
      workspaceId: invite.workspaceId,
      createdAccount: false,
      convertedConsumer: false,
      secondMembership: priorMemberships >= 1,
    };
  }

  if (existing) {
    if (!input.actingUserId) {
      return {
        ok: false,
        error: "Sign in with this email to accept the invite.",
        code: "NEED_SIGN_IN",
      };
    }

    const acting = await prisma.user.findFirst({
      where: { id: input.actingUserId },
      select: { id: true, email: true, disabledAt: true },
    });
    if (!acting || acting.disabledAt) {
      return { ok: false, error: "This account is disabled." };
    }
    // Session email must match invite email (case-insensitive).
    if (
      acting.id !== existing.id ||
      normalizeEmail(acting.email) !== inviteEmail
    ) {
      return {
        ok: false,
        error: "You’re signed in with a different email. Sign out and try again.",
        code: "WRONG_ACCOUNT",
      };
    }

    const priorMemberships = await prisma.workspaceMember.count({
      where: { userId: existing.id, status: "ACTIVE" },
    });

    const convertedConsumer =
      existing.isBuyer ||
      existing.isSeller ||
      existing.role === "BUYER";

    await prisma.workspaceMember.upsert({
      where: {
        workspaceId_userId: {
          workspaceId: invite.workspaceId,
          userId: existing.id,
        },
      },
      create: {
        workspaceId: invite.workspaceId,
        userId: existing.id,
        role: invite.role,
        status: "ACTIVE",
        invitedById: invite.invitedById,
        joinedAt: new Date(),
      },
      update: {
        role: invite.role,
        status: "ACTIVE",
        joinedAt: new Date(),
      },
    });
    await reconcileUserPlatformStaffState(existing.id);
    await prisma.workspaceInvite.update({
      where: { id: invite.id },
      data: { status: "ACCEPTED", acceptedAt: new Date() },
    });

    return {
      ok: true,
      userId: existing.id,
      workspaceId: invite.workspaceId,
      createdAccount: false,
      convertedConsumer,
      secondMembership: priorMemberships >= 1,
    };
  }

  // New email: invite proves join permission, but identity requires password signup.
  // Possession of URL alone cannot create a session — credentials required.
  // An existing account never reaches this seed. Acceptance does not copy the
  // invitation snapshot over a prepared or intentionally cleared profile.
  const profileAction = inviteAcceptanceProfileAction(Boolean(existing));
  switch (profileAction) {
    case "keep-prepared-profile":
      return {
        ok: false,
        error: "Sign in with this email to accept the invite.",
        code: "NEED_SIGN_IN",
      };
    case "seed-new-account":
      break;
    default: {
      const _never: never = profileAction;
      return _never;
    }
  }
  const snapshot = profileFromInviteSnapshot(invite);
  const name =
    snapshot?.displayName ||
    input.name?.trim() ||
    composeStaffDisplayName(invite.firstName ?? "", invite.lastName ?? "");
  const newAccountPassword = input.password ?? "";
  if (!snapshot && (!name || name.length < 1)) {
    return { ok: false, error: "Name is required to create your account." };
  }
  if (newAccountPassword.length < 8) {
    return { ok: false, error: "Password must be at least 8 characters." };
  }

  // Flat writes only — nested user.create fails on PrismaNeonHttp (Workers).
  // Order: User (+ profile + consents) → ACTIVE WorkspaceMember → ACCEPTED.
  // Do not reconcile before membership exists (would demote to BUYER).
  const { userId } = await createAgentAccountFromInvite(prisma, {
    name: name || snapshot?.displayName || inviteEmail,
    email: inviteEmail,
    password: newAccountPassword,
    profile: snapshot,
    workspaceId: invite.workspaceId,
  });

  const now = new Date();

  await prisma.workspaceMember.create({
    data: {
      workspaceId: invite.workspaceId,
      userId,
      role: invite.role,
      status: "ACTIVE",
      invitedById: invite.invitedById,
      joinedAt: now,
    },
  });

  await prisma.workspaceInvite.update({
    where: { id: invite.id },
    data: { status: "ACCEPTED", acceptedAt: now },
  });

  return {
    ok: true,
    userId,
    workspaceId: invite.workspaceId,
    createdAccount: true,
    convertedConsumer: false,
    secondMembership: false,
  };
}
