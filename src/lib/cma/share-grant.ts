/**
 * Server-owned CMA invitation. Clients may set a recipient name.
 * They cannot choose the bound consumer, the expiry, or the view stamp.
 */

import type { Role } from "@prisma/client";
import { VOW_VERSION } from "@/lib/vow";
import type { CmaSubjectSnapshot } from "@/lib/cma/schema";

export const CMA_INVITATION_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export type ShareGrant = {
  recipientUserId: string;
  leadId: string;
  expiresAt: string;
  viewedAt?: string;
};

export type CmaAccessDenial =
  | "STANDALONE"
  | "REVOKED"
  | "EXPIRED"
  | "UNAUTHENTICATED"
  | "WRONG_RECIPIENT"
  | "WRONG_TENANT"
  | "INELIGIBLE"
  | "EMAIL_UNVERIFIED"
  | "VOW_REQUIRED";

export type CmaAccessViewer = {
  id: string;
  workspaceId: string | null;
  role: Role;
  emailVerified: Date | string | null;
  vowAcceptedAt: Date | string | null;
  vowVersion: string | null;
};

export function invitationExpiry(now: Date): string {
  return new Date(now.getTime() + CMA_INVITATION_DAYS * DAY_MS).toISOString();
}

export function readShareGrant(snapshot: CmaSubjectSnapshot | null): ShareGrant | null {
  const grant = snapshot?.shareGrant;
  if (!grant?.recipientUserId || !grant.leadId || !grant.expiresAt) return null;
  return grant;
}

export function dropShareGrant(snapshot: CmaSubjectSnapshot): CmaSubjectSnapshot {
  const { shareGrant: _grant, ...rest } = snapshot;
  return rest;
}

/** Keep the stored grant even when a client echoes the snapshot. */
export function retainServerShareState(
  stored: CmaSubjectSnapshot,
  next: CmaSubjectSnapshot,
): CmaSubjectSnapshot {
  const { shareGrant: _clientGrant, ...rest } = next;
  const grant = readShareGrant(stored);
  return grant ? { ...rest, shareGrant: grant } : rest;
}

export function subjectForAgent(snapshot: CmaSubjectSnapshot | null): CmaSubjectSnapshot | null {
  if (!snapshot) return null;
  return dropShareGrant(snapshot);
}

export function applyAgentSnapshotEdit(
  stored: CmaSubjectSnapshot,
  edit: {
    studioSession?: CmaSubjectSnapshot["studioSession"];
    recipientName?: string | null;
    reportAppearance?: CmaSubjectSnapshot["reportAppearance"];
    leadChanged: boolean;
  },
): CmaSubjectSnapshot {
  const base = edit.leadChanged ? dropShareGrant(stored) : stored;
  const recipientName =
    edit.recipientName === undefined
      ? base.recipientName
      : edit.recipientName?.trim() || null;
  return {
    ...base,
    ...(edit.studioSession ? { studioSession: edit.studioSession } : {}),
    ...(edit.reportAppearance ? { reportAppearance: edit.reportAppearance } : {}),
    recipientName,
  };
}

export function buildShareGrant(input: {
  recipientUserId: string;
  leadId: string;
  now: Date;
  viewedAt?: string;
}): ShareGrant {
  return {
    recipientUserId: input.recipientUserId,
    leadId: input.leadId,
    expiresAt: invitationExpiry(input.now),
    ...(input.viewedAt ? { viewedAt: input.viewedAt } : {}),
  };
}

function hasTimestamp(value: Date | string | null | undefined): boolean {
  if (!value) return false;
  const date = typeof value === "string" ? new Date(value) : value;
  return !Number.isNaN(date.getTime());
}

function isConsumerRole(role: Role): boolean {
  switch (role) {
    case "BUYER":
    case "SELLER":
      return true;
    case "AGENT":
    case "ADMIN":
      return false;
    default: {
      const _exhaustive: never = role;
      return _exhaustive;
    }
  }
}

/**
 * Restricted CMA content. The email-verification grace period is not accepted.
 */
export function evaluateCmaRecipientAccess(input: {
  grant: ShareGrant | null;
  revokedAt: Date | null;
  reportWorkspaceId: string;
  viewer: CmaAccessViewer | null;
  now: Date;
}): { ok: true } | { ok: false; reason: CmaAccessDenial } {
  if (!input.grant) return { ok: false, reason: "STANDALONE" };
  if (input.revokedAt) return { ok: false, reason: "REVOKED" };
  const expires = Date.parse(input.grant.expiresAt);
  if (!Number.isFinite(expires) || input.now.getTime() >= expires) {
    return { ok: false, reason: "EXPIRED" };
  }
  if (!input.viewer) return { ok: false, reason: "UNAUTHENTICATED" };
  if (input.viewer.id !== input.grant.recipientUserId) {
    return { ok: false, reason: "WRONG_RECIPIENT" };
  }
  if (!input.viewer.workspaceId || input.viewer.workspaceId !== input.reportWorkspaceId) {
    return { ok: false, reason: "WRONG_TENANT" };
  }
  if (!isConsumerRole(input.viewer.role)) return { ok: false, reason: "INELIGIBLE" };
  if (!hasTimestamp(input.viewer.emailVerified)) {
    return { ok: false, reason: "EMAIL_UNVERIFIED" };
  }
  if (
    !hasTimestamp(input.viewer.vowAcceptedAt) ||
    input.viewer.vowVersion !== VOW_VERSION
  ) {
    return { ok: false, reason: "VOW_REQUIRED" };
  }
  return { ok: true };
}
