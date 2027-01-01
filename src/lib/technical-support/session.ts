import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { extractTrustedRequestHostname } from "@/lib/tenancy/extract-request-hostname";
import { resolveRequestTenancy } from "@/lib/tenancy/resolve-request-tenancy";
import { writeTechnicalAuditEvent } from "@/lib/technical-support/audit";
import { hashToken, randomToken, signValue, verifySignedValue } from "@/lib/technical-support/crypto";
import {
  TECHNICAL_HANDOFF_TTL_MS,
  TECHNICAL_SESSION_TTL_MS,
  TECHNICAL_SUPPORT_COOKIE,
  hostnameMatchesSession,
  sessionIsActive,
  staffMayAccessWorkspace,
} from "@/lib/technical-support/policy";

export type TechnicalSupportSessionContext = {
  sessionId: string;
  staffId: string;
  userId: string;
  email: string;
  name: string | null;
  workspaceId: string;
  workspaceName: string;
  hostname: string;
  expiresAt: Date;
  grants: Array<{ action: string; expiresAt: Date; revokedAt: Date | null }>;
};

export async function readTechnicalAccessGlobalDisabled(): Promise<boolean> {
  const row = await prisma.technicalAccessGlobalControl.findUnique({
    where: { id: "global" },
  });
  return row?.disabled ?? true;
}

export async function loadActiveTechnicalStaffForUser(userId: string) {
  return prisma.technicalStaff.findUnique({
    where: { userId },
    include: {
      user: { select: { id: true, email: true, name: true, disabledAt: true } },
      workspaces: { select: { workspaceId: true } },
    },
  });
}

export async function staffCanAccessWorkspace(
  staffId: string,
  workspaceId: string,
): Promise<boolean> {
  const [globalDisabled, staff, workspaceAccess] = await Promise.all([
    readTechnicalAccessGlobalDisabled(),
    prisma.technicalStaff.findUnique({
      where: { id: staffId },
      include: { workspaces: { select: { workspaceId: true } } },
    }),
    prisma.technicalWorkspaceAccess.findUnique({ where: { workspaceId } }),
  ]);
  if (!staff) return false;
  return staffMayAccessWorkspace({
    staffStatus: staff.status,
    accessScope: staff.accessScope,
    selectedWorkspaceIds: staff.workspaces.map((row) => row.workspaceId),
    workspaceId,
    globalDisabled,
    workspaceDisabled: workspaceAccess?.disabled ?? false,
  });
}

export async function createTechnicalSupportSession(input: {
  staffId: string;
  workspaceId: string;
  hostname: string;
  reason: string;
}) {
  const allowed = await staffCanAccessWorkspace(input.staffId, input.workspaceId);
  if (!allowed) {
    throw new Error("WORKSPACE_DENIED");
  }
  const expiresAt = new Date(Date.now() + TECHNICAL_SESSION_TTL_MS);
  const session = await prisma.technicalSupportSession.create({
    data: {
      staffId: input.staffId,
      workspaceId: input.workspaceId,
      hostname: input.hostname.trim().toLowerCase(),
      reason: input.reason.trim().slice(0, 240),
      expiresAt,
    },
  });
  await writeTechnicalAuditEvent({
    staffId: input.staffId,
    sessionId: session.id,
    workspaceId: input.workspaceId,
    hostname: session.hostname,
    action: "session_start",
    summary: "Technical support session started",
  });
  return session;
}

export async function mintTechnicalSupportHandoff(input: {
  sessionId: string;
  hostname: string;
}) {
  const raw = randomToken();
  const expiresAt = new Date(Date.now() + TECHNICAL_HANDOFF_TTL_MS);
  await prisma.technicalSupportHandoff.create({
    data: {
      sessionId: input.sessionId,
      tokenHash: hashToken(raw),
      hostname: input.hostname.trim().toLowerCase(),
      expiresAt,
    },
  });
  return { code: raw, expiresAt };
}

export async function consumeTechnicalSupportHandoff(input: {
  code: string;
  hostname: string;
}) {
  const tokenHash = hashToken(input.code);
  const row = await prisma.technicalSupportHandoff.findUnique({
    where: { tokenHash },
    include: {
      session: {
        include: {
          staff: { include: { user: { select: { disabledAt: true } } } },
        },
      },
    },
  });
  if (!row || row.consumedAt || row.expiresAt.getTime() <= Date.now()) {
    return null;
  }
  if (
    !hostnameMatchesSession({
      requestHostname: input.hostname,
      sessionHostname: row.hostname,
    })
  ) {
    return null;
  }
  if (
    !sessionIsActive({
      status: row.session.status,
      expiresAt: row.session.expiresAt,
      revokedAt: row.session.revokedAt,
      endedAt: row.session.endedAt,
    })
  ) {
    return null;
  }
  const consumed = await prisma.technicalSupportHandoff.updateMany({
    where: { id: row.id, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  if (consumed.count !== 1) return null;
  return row.session;
}

export function supportCookieValue(sessionId: string): string {
  return signValue(sessionId);
}

export async function readSupportSessionIdFromCookies(): Promise<string | null> {
  try {
    const jar = await cookies();
    return verifySignedValue(jar.get(TECHNICAL_SUPPORT_COOKIE)?.value);
  } catch {
    return null;
  }
}

export async function resolveTechnicalSupportSession(
  request: Request,
): Promise<TechnicalSupportSessionContext | null> {
  const sessionId = await readSupportSessionIdFromCookies();
  if (!sessionId) return null;
  const hostname = extractTrustedRequestHostname(request);
  const tenancy = await resolveRequestTenancy(request);
  if (!tenancy.ok) return null;

  const session = await prisma.technicalSupportSession.findUnique({
    where: { id: sessionId },
    include: {
      staff: {
        include: {
          user: { select: { id: true, email: true, name: true, disabledAt: true } },
        },
      },
      workspace: { select: { id: true, name: true, status: true } },
    },
  });
  if (!session) return null;
  if (session.staff.user.disabledAt) return null;
  if (
    !sessionIsActive({
      status: session.status,
      expiresAt: session.expiresAt,
      revokedAt: session.revokedAt,
      endedAt: session.endedAt,
    })
  ) {
    return null;
  }
  if (
    !hostnameMatchesSession({
      requestHostname: hostname,
      sessionHostname: session.hostname,
    })
  ) {
    return null;
  }
  if (session.workspaceId !== tenancy.workspaceId) return null;
  if (session.workspace.status !== "ACTIVE" && session.workspace.status !== "TRIAL") {
    return null;
  }
  const allowed = await staffCanAccessWorkspace(session.staffId, session.workspaceId);
  if (!allowed) return null;

  const grants = await prisma.technicalPermissionGrant.findMany({
    where: {
      staffId: session.staffId,
      workspaceId: session.workspaceId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { action: true, expiresAt: true, revokedAt: true },
  });

  await prisma.technicalSupportSession.update({
    where: { id: session.id },
    data: { lastSeenAt: new Date() },
  });

  return {
    sessionId: session.id,
    staffId: session.staffId,
    userId: session.staff.user.id,
    email: session.staff.user.email,
    name: session.staff.user.name,
    workspaceId: session.workspaceId,
    workspaceName: session.workspace.name,
    hostname: session.hostname,
    expiresAt: session.expiresAt,
    grants,
  };
}

export async function endTechnicalSupportSession(sessionId: string) {
  await prisma.technicalSupportSession.updateMany({
    where: { id: sessionId, status: "ACTIVE" },
    data: { status: "ENDED", endedAt: new Date() },
  });
}

export async function hasTechnicalSupportCookie(): Promise<boolean> {
  return Boolean(await readSupportSessionIdFromCookies());
}
