import { resolveStoredContactUpdateRequest } from "@/lib/agent/contact-update-request";
import {
  decideEmailUpdateResolution,
  decidePhoneUpdateResolution,
  newestSystemEvidenceAt,
  sameWorkspace,
  type ContactUpdateResolution,
  type ContactUpdateSkipReason,
} from "@/lib/agent/contact-update-resolution";
import { emailVerificationNeedsHistory } from "@/lib/crm/contact-verification";
import { prisma } from "@/lib/prisma";

const EVIDENCE_TYPES = [
  "contact_verify",
  "email_system_verified",
  "email_agent_verified",
] as const;

export type ContactUpdateReconcileCounts = {
  workspaces: number;
  pendingPhone: number;
  pendingEmail: number;
  resolvedPhone: number;
  resolvedEmail: number;
  skippedNotVerified: number;
  skippedPredatingEvidence: number;
  skippedValueMismatch: number;
};

function emptyCounts(): ContactUpdateReconcileCounts {
  return {
    workspaces: 0,
    pendingPhone: 0,
    pendingEmail: 0,
    resolvedPhone: 0,
    resolvedEmail: 0,
    skippedNotVerified: 0,
    skippedPredatingEvidence: 0,
    skippedValueMismatch: 0,
  };
}

function countSkip(
  counts: ContactUpdateReconcileCounts,
  decision: ContactUpdateResolution,
) {
  if (decision.resolve) return;
  const reason: ContactUpdateSkipReason = decision.reason;
  switch (reason) {
    case "not_verified":
      counts.skippedNotVerified += 1;
      return;
    case "evidence_predates_request":
      counts.skippedPredatingEvidence += 1;
      return;
    case "value_mismatch":
      counts.skippedValueMismatch += 1;
      return;
    case "not_pending":
      return;
    default: {
      const _exhaustive: never = reason;
      return _exhaustive;
    }
  }
}

/**
 * Clear pending contact-update timestamps when the current phone or email
 * was verified after that request. Tenant evidence stays inside the user's
 * workspace. A second run does not write again.
 */
export async function reconcileVerifiedContactUpdateRequests(): Promise<ContactUpdateReconcileCounts> {
  const counts = emptyCounts();
  const users = await prisma.user.findMany({
    where: {
      workspaceId: { not: null },
      OR: [
        { phoneUpdateRequestedAt: { not: null } },
        { emailUpdateRequestedAt: { not: null } },
      ],
    },
    select: {
      id: true,
      workspaceId: true,
      email: true,
      phone: true,
      emailVerified: true,
      emailSystemVerifiedAt: true,
      emailVerificationMethod: true,
      emailVerificationOverride: true,
      emailVerificationOverrideAt: true,
      emailVerificationOverrideValue: true,
      phoneOtpVerifiedAt: true,
      phoneVerifiedAt: true,
      phoneVerificationOverride: true,
      phoneVerificationOverrideAt: true,
      phoneVerificationOverrideValue: true,
      phoneUpdateRequestedAt: true,
      emailUpdateRequestedAt: true,
    },
  });

  const workspaces = new Set<string>();
  const historyUserIds: string[] = [];
  for (const user of users) {
    if (user.workspaceId) workspaces.add(user.workspaceId);
    if (
      user.emailUpdateRequestedAt &&
      emailVerificationNeedsHistory({
        email: user.email,
        emailVerifiedAt: user.emailVerified,
        emailSystemVerifiedAt: user.emailSystemVerifiedAt,
        method: user.emailVerificationMethod,
        override: user.emailVerificationOverride,
      })
    ) {
      historyUserIds.push(user.id);
    }
  }
  counts.workspaces = workspaces.size;

  const evidenceAtByCustomer = new Map<string, Date | null>();
  if (historyUserIds.length > 0) {
    const leads = await prisma.lead.findMany({
      where: { customerId: { in: historyUserIds } },
      select: { id: true, customerId: true, workspaceId: true },
    });
    const userById = new Map(users.map((user) => [user.id, user]));
    const leadIds: string[] = [];
    const customerByLead = new Map<string, string>();
    for (const lead of leads) {
      if (!lead.customerId) continue;
      const user = userById.get(lead.customerId);
      if (!user || !sameWorkspace(user.workspaceId, lead.workspaceId)) continue;
      leadIds.push(lead.id);
      customerByLead.set(lead.id, lead.customerId);
    }
    const rows =
      leadIds.length === 0
        ? []
        : await prisma.leadActivity.findMany({
            where: { leadId: { in: leadIds }, type: { in: [...EVIDENCE_TYPES] } },
            select: {
              leadId: true,
              type: true,
              body: true,
              userId: true,
              meta: true,
              createdAt: true,
            },
            orderBy: { createdAt: "desc" },
          });
    const logIds = new Set<string>();
    for (const row of rows) {
      if (!row.meta || typeof row.meta !== "object" || Array.isArray(row.meta)) {
        continue;
      }
      const id = (row.meta as { emailLogId?: unknown }).emailLogId;
      if (typeof id === "string" && id.trim()) logIds.add(id.trim());
    }
    const logs =
      logIds.size === 0
        ? []
        : await prisma.leadEmailLog.findMany({
            where: { id: { in: [...logIds] } },
            select: { id: true, toEmail: true },
          });
    const emailByLogId = new Map(logs.map((log) => [log.id, log.toEmail]));
    const rowsByCustomer = new Map<string, typeof rows>();
    for (const row of rows) {
      const customerId = customerByLead.get(row.leadId);
      if (!customerId) continue;
      const list = rowsByCustomer.get(customerId) ?? [];
      list.push(row);
      rowsByCustomer.set(customerId, list);
    }
    for (const userId of historyUserIds) {
      const user = userById.get(userId);
      if (!user) continue;
      evidenceAtByCustomer.set(
        userId,
        newestSystemEvidenceAt(
          rowsByCustomer.get(userId) ?? [],
          user.email,
          emailByLogId,
        ),
      );
    }
  }

  for (const user of users) {
    if (user.phoneUpdateRequestedAt) {
      counts.pendingPhone += 1;
      const decision = decidePhoneUpdateResolution({
        requestedAt: user.phoneUpdateRequestedAt,
        phone: user.phone,
        phoneOtpVerifiedAt: user.phoneOtpVerifiedAt,
        phoneVerifiedAt: user.phoneVerifiedAt,
        override: user.phoneVerificationOverride,
        overrideAt: user.phoneVerificationOverrideAt,
        overrideValue: user.phoneVerificationOverrideValue,
      });
      if (!decision.resolve) {
        countSkip(counts, decision);
      } else {
        const outcome = await resolveStoredContactUpdateRequest({
          customerId: user.id,
          channel: "phone",
        });
        if (outcome.changed) counts.resolvedPhone += 1;
      }
    }

    if (user.emailUpdateRequestedAt) {
      counts.pendingEmail += 1;
      const evidenceAt = evidenceAtByCustomer.get(user.id) ?? null;
      const decision = decideEmailUpdateResolution({
        requestedAt: user.emailUpdateRequestedAt,
        email: user.email,
        emailVerifiedAt: user.emailVerified,
        emailSystemVerifiedAt: user.emailSystemVerifiedAt,
        method: user.emailVerificationMethod,
        override: user.emailVerificationOverride,
        overrideAt: user.emailVerificationOverrideAt,
        overrideValue: user.emailVerificationOverrideValue,
        evidence: evidenceAt ? "system" : null,
        evidenceAt,
        evidenceMatchesCurrent: evidenceAt != null,
      });
      if (!decision.resolve) {
        countSkip(counts, decision);
      } else {
        const outcome = await resolveStoredContactUpdateRequest({
          customerId: user.id,
          channel: "email",
          evidence: evidenceAt ? "system" : null,
          evidenceAt,
          evidenceMatchesCurrent: evidenceAt != null,
        });
        if (outcome.changed) counts.resolvedEmail += 1;
      }
    }
  }

  return counts;
}
