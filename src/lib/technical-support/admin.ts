import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { writePlatformAuditEvent } from "@/lib/platform/audit";
import { writeTechnicalAuditEvent } from "@/lib/technical-support/audit";
import {
  TECHNICAL_GRANT_DEFAULT_MS,
  isTechnicalMutationAction,
} from "@/lib/technical-support/policy";
import {
  TechnicalAccessAdminError,
  assertWorkspaceIdsAreCurrent,
  authorizedWorkspaceIds,
  isBroadTechnicalAccess,
  normalizeWorkspaceIds,
  parseTechnicalAccessScope,
  removedWorkspaceIds,
} from "@/lib/technical-support/access";

export async function listTechnicalStaffDirectory() {
  const [staff, workspaces, global, sessions, grants, audit] = await Promise.all([
    prisma.technicalStaff.findMany({
      include: {
        user: { select: { email: true, name: true, disabledAt: true } },
        workspaces: { select: { workspaceId: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.workspace.findMany({
      where: { status: { in: ["ACTIVE", "TRIAL"] } },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        technicalWorkspaceAccess: true,
        domains: {
          where: { status: "ACTIVE" },
          select: { hostname: true, role: true },
          take: 4,
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.technicalAccessGlobalControl.findUnique({ where: { id: "global" } }),
    prisma.technicalSupportSession.findMany({
      where: { status: "ACTIVE", expiresAt: { gt: new Date() } },
      include: {
        staff: { include: { user: { select: { email: true } } } },
        workspace: { select: { name: true } },
      },
      orderBy: { startedAt: "desc" },
      take: 50,
    }),
    prisma.technicalPermissionGrant.findMany({
      where: { revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.technicalAuditEvent.findMany({
      orderBy: { createdAt: "desc" },
      take: 80,
    }),
  ]);
  return {
    globalDisabled: global?.disabled ?? true,
    staff: staff.map((row) => ({
      id: row.id,
      email: row.user.email,
      name: row.user.name,
      status: row.status,
      accessScope: row.accessScope,
      mfaEnabled: Boolean(row.mfaEnabledAt),
      workspaceIds: row.workspaces.map((item) => item.workspaceId),
    })),
    workspaces: workspaces.map((workspace) => ({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      status: workspace.status,
      hostname:
        workspace.domains.find((domain) => domain.role === "PRIMARY")?.hostname ??
        workspace.domains[0]?.hostname ??
        null,
      disabled: workspace.technicalWorkspaceAccess?.disabled ?? false,
      testConsumerUserId:
        workspace.technicalWorkspaceAccess?.testConsumerUserId ?? null,
    })),
    sessions,
    grants,
    audit,
  };
}

export async function createTechnicalStaffAccount(input: {
  email: string;
  name: string;
  password: string;
  operatorId: string;
}) {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.user.findFirst({
    where: { email, workspaceId: null },
    select: { id: true },
  });
  if (existing) {
    throw new Error("A platform identity with that email already exists");
  }
  const password = await bcrypt.hash(input.password, 12);
  const user = await prisma.user.create({
    data: {
      email,
      name: input.name.trim() || email,
      password,
      role: "BUYER",
      workspaceId: null,
      isBuyer: false,
      isSeller: false,
    },
  });
  const staff = await prisma.technicalStaff.create({
    data: {
      userId: user.id,
      createdByOperatorId: input.operatorId,
      accessScope: "SELECTED",
    },
  });
  await writePlatformAuditEvent({
    actorOperatorId: input.operatorId,
    actorType: "OPERATOR",
    action: "technical_staff_created",
    entityType: "TechnicalStaff",
    entityId: staff.id,
    summary: "Technical staff account created",
  });
  return staff;
}

export async function resetTechnicalStaffMfa(input: {
  staffId: string;
  confirmReset: boolean;
  operatorId: string;
}) {
  if (input.confirmReset !== true) {
    throw new TechnicalAccessAdminError(
      "Confirm MFA reset before continuing",
      400,
      "MFA_RESET_CONFIRMATION_REQUIRED",
    );
  }
  const staff = await prisma.technicalStaff.findUnique({
    where: { id: input.staffId },
    select: { id: true },
  });
  if (!staff) {
    throw new TechnicalAccessAdminError(
      "Technical staff not found",
      404,
      "STAFF_NOT_FOUND",
    );
  }
  await prisma.$transaction([
    prisma.technicalStaff.update({
      where: { id: staff.id },
      data: { mfaSecretEnc: null, mfaEnabledAt: null },
    }),
    prisma.technicalSupportSession.updateMany({
      where: { staffId: staff.id, status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: new Date() },
    }),
    prisma.technicalPermissionGrant.updateMany({
      where: { staffId: staff.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
  await writePlatformAuditEvent({
    actorOperatorId: input.operatorId,
    actorType: "OPERATOR",
    action: "technical_staff_mfa_reset",
    entityType: "TechnicalStaff",
    entityId: staff.id,
    summary: "Technical staff MFA reset",
  });
  await writeTechnicalAuditEvent({
    staffId: staff.id,
    action: "mfa_reset",
    summary: "Master Admin reset technical staff MFA",
  });
  return { ok: true as const };
}

export async function setTechnicalStaffDisabled(input: {
  staffId: string;
  disabled: boolean;
  operatorId: string;
}) {
  const staff = await prisma.technicalStaff.update({
    where: { id: input.staffId },
    data: {
      status: input.disabled ? "DISABLED" : "ACTIVE",
      disabledAt: input.disabled ? new Date() : null,
    },
  });
  if (input.disabled) {
    await prisma.technicalSupportSession.updateMany({
      where: { staffId: input.staffId, status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: new Date() },
    });
  }
  await writePlatformAuditEvent({
    actorOperatorId: input.operatorId,
    actorType: "OPERATOR",
    action: input.disabled ? "technical_staff_disabled" : "technical_staff_enabled",
    entityType: "TechnicalStaff",
    entityId: staff.id,
    summary: input.disabled
      ? "Technical staff disabled"
      : "Technical staff enabled",
  });
  return staff;
}

export async function setTechnicalStaffAccess(input: {
  staffId: string;
  accessScope: unknown;
  workspaceIds: unknown;
  confirmBroadAccess?: boolean;
  operatorId: string;
}) {
  const staffId = input.staffId.trim();
  if (!staffId) {
    throw new TechnicalAccessAdminError(
      "Technical staff is required",
      400,
      "INVALID_STAFF",
    );
  }

  const accessScope = parseTechnicalAccessScope(input.accessScope);
  const requestedWorkspaceIds =
    accessScope === "SELECTED" ? normalizeWorkspaceIds(input.workspaceIds) : [];

  const staff = await prisma.technicalStaff.findUnique({
    where: { id: staffId },
    include: { workspaces: { select: { workspaceId: true } } },
  });
  if (!staff) {
    throw new TechnicalAccessAdminError(
      "Technical staff not found",
      404,
      "STAFF_NOT_FOUND",
    );
  }

  const currentWorkspaces = await prisma.workspace.findMany({
    where: { status: { in: ["ACTIVE", "TRIAL"] } },
    select: { id: true },
  });
  const currentWorkspaceIds = currentWorkspaces.map((workspace) => workspace.id);
  if (accessScope === "SELECTED") {
    assertWorkspaceIdsAreCurrent(requestedWorkspaceIds, currentWorkspaceIds);
  }

  if (
    isBroadTechnicalAccess({
      accessScope,
      workspaceIds: requestedWorkspaceIds,
      currentWorkspaceIds,
    }) &&
    input.confirmBroadAccess !== true
  ) {
    throw new TechnicalAccessAdminError(
      "Broad workspace access requires explicit confirmation",
      400,
      "BROAD_ACCESS_CONFIRMATION_REQUIRED",
    );
  }

  const previousAuthorizedIds = authorizedWorkspaceIds({
    accessScope: staff.accessScope,
    selectedWorkspaceIds: staff.workspaces.map((row) => row.workspaceId),
    currentWorkspaceIds,
  });
  const nextAuthorizedIds = authorizedWorkspaceIds({
    accessScope,
    selectedWorkspaceIds: requestedWorkspaceIds,
    currentWorkspaceIds,
  });
  const removedIds = removedWorkspaceIds(
    previousAuthorizedIds,
    nextAuthorizedIds,
  );
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.technicalStaff.update({
      where: { id: staffId },
      data: { accessScope },
    });
    await tx.technicalStaffWorkspace.deleteMany({
      where: { staffId },
    });
    if (accessScope === "SELECTED" && requestedWorkspaceIds.length > 0) {
      await tx.technicalStaffWorkspace.createMany({
        data: requestedWorkspaceIds.map((workspaceId) => ({
          staffId,
          workspaceId,
        })),
      });
    }

    if (removedIds.length > 0) {
      const sessions = await tx.technicalSupportSession.findMany({
        where: {
          staffId,
          workspaceId: { in: removedIds },
          status: "ACTIVE",
        },
        select: { id: true },
      });
      const sessionIds = sessions.map((session) => session.id);
      if (sessionIds.length > 0) {
        await tx.technicalSupportSession.updateMany({
          where: { id: { in: sessionIds }, status: "ACTIVE" },
          data: { status: "REVOKED", revokedAt: now },
        });
        await tx.technicalSupportHandoff.updateMany({
          where: { sessionId: { in: sessionIds }, consumedAt: null },
          data: { consumedAt: now },
        });
      }
      await tx.technicalPermissionGrant.updateMany({
        where: {
          staffId,
          workspaceId: { in: removedIds },
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
    }

    await writePlatformAuditEvent(
      {
        actorOperatorId: input.operatorId,
        actorType: "OPERATOR",
        action: "technical_staff_access_updated",
        entityType: "TechnicalStaff",
        entityId: staffId,
        summary: "Technical staff workspace access updated",
        metadata: {
          accessScope,
          selectedCount: nextAuthorizedIds.length,
          removedCount: removedIds.length,
        },
      },
      tx,
    );
    await writeTechnicalAuditEvent(
      {
        staffId,
        action: "access_updated",
        summary: "Technical staff workspace access updated",
        metadata: {
          accessScope,
          selectedCount: nextAuthorizedIds.length,
          removedWorkspaceIds: removedIds,
        },
      },
      tx,
    );
  });
}

export async function grantTechnicalPermission(input: {
  staffId: string;
  workspaceId: string;
  action: string;
  reason: string;
  operatorId: string;
  expiresAt?: Date;
}) {
  if (!isTechnicalMutationAction(input.action)) {
    throw new Error("Unsupported mutation permission");
  }
  const grant = await prisma.technicalPermissionGrant.create({
    data: {
      staffId: input.staffId,
      workspaceId: input.workspaceId,
      action: input.action,
      reason: input.reason.trim().slice(0, 240),
      grantedByOperatorId: input.operatorId,
      expiresAt: input.expiresAt ?? new Date(Date.now() + TECHNICAL_GRANT_DEFAULT_MS),
    },
  });
  await writeTechnicalAuditEvent({
    staffId: input.staffId,
    workspaceId: input.workspaceId,
    action: "grant_created",
    summary: `Granted ${input.action}`,
  });
  return grant;
}

export async function revokeTechnicalPermission(input: {
  grantId: string;
  operatorId: string;
}) {
  const grant = await prisma.technicalPermissionGrant.update({
    where: { id: input.grantId },
    data: { revokedAt: new Date() },
  });
  await writePlatformAuditEvent({
    actorOperatorId: input.operatorId,
    actorType: "OPERATOR",
    action: "technical_grant_revoked",
    entityType: "TechnicalPermissionGrant",
    entityId: grant.id,
    summary: "Technical permission grant revoked",
  });
}

export async function revokeTechnicalSession(input: {
  sessionId: string;
  operatorId: string;
}) {
  await prisma.technicalSupportSession.updateMany({
    where: { id: input.sessionId, status: "ACTIVE" },
    data: { status: "REVOKED", revokedAt: new Date() },
  });
  await writePlatformAuditEvent({
    actorOperatorId: input.operatorId,
    actorType: "OPERATOR",
    action: "technical_session_revoked",
    entityType: "TechnicalSupportSession",
    entityId: input.sessionId,
    summary: "Technical support session revoked",
  });
}

export async function setTechnicalGlobalDisabled(input: {
  disabled: boolean;
  operatorId: string;
}) {
  await prisma.technicalAccessGlobalControl.upsert({
    where: { id: "global" },
    create: {
      id: "global",
      disabled: input.disabled,
      disabledAt: input.disabled ? new Date() : null,
      disabledByOperatorId: input.operatorId,
    },
    update: {
      disabled: input.disabled,
      disabledAt: input.disabled ? new Date() : null,
      disabledByOperatorId: input.operatorId,
    },
  });
  if (input.disabled) {
    await prisma.technicalSupportSession.updateMany({
      where: { status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: new Date() },
    });
  }
}

export async function setTechnicalWorkspaceDisabled(input: {
  workspaceId: string;
  disabled: boolean;
  testConsumerUserId?: string | null;
}) {
  await prisma.technicalWorkspaceAccess.upsert({
    where: { workspaceId: input.workspaceId },
    create: {
      workspaceId: input.workspaceId,
      disabled: input.disabled,
      disabledAt: input.disabled ? new Date() : null,
      testConsumerUserId: input.testConsumerUserId ?? null,
    },
    update: {
      disabled: input.disabled,
      disabledAt: input.disabled ? new Date() : null,
      ...(input.testConsumerUserId !== undefined
        ? { testConsumerUserId: input.testConsumerUserId }
        : {}),
    },
  });
  if (input.disabled) {
    await prisma.technicalSupportSession.updateMany({
      where: { workspaceId: input.workspaceId, status: "ACTIVE" },
      data: { status: "REVOKED", revokedAt: new Date() },
    });
  }
}
