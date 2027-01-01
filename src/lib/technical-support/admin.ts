import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { writePlatformAuditEvent } from "@/lib/platform/audit";
import { writeTechnicalAuditEvent } from "@/lib/technical-support/audit";
import {
  TECHNICAL_GRANT_DEFAULT_MS,
  isTechnicalMutationAction,
} from "@/lib/technical-support/policy";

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
  accessScope: "SELECTED" | "ALL_CURRENT_AND_FUTURE";
  workspaceIds: string[];
  operatorId: string;
}) {
  await prisma.technicalStaff.update({
    where: { id: input.staffId },
    data: { accessScope: input.accessScope },
  });
  await prisma.technicalStaffWorkspace.deleteMany({
    where: { staffId: input.staffId },
  });
  if (input.accessScope === "SELECTED" && input.workspaceIds.length > 0) {
    await prisma.technicalStaffWorkspace.createMany({
      data: input.workspaceIds.map((workspaceId) => ({
        staffId: input.staffId,
        workspaceId,
      })),
    });
  }
  await writePlatformAuditEvent({
    actorOperatorId: input.operatorId,
    actorType: "OPERATOR",
    action: "technical_staff_access_updated",
    entityType: "TechnicalStaff",
    entityId: input.staffId,
    summary: "Technical staff workspace access updated",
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
