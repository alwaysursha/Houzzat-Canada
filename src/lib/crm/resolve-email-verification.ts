import { prisma } from "@/lib/prisma";
import {
  emailVerificationNeedsHistory,
  emailVerificationTag,
  evidenceByLeadId,
  type EmailVerificationEvidence,
  type EmailVerificationTag,
} from "@/lib/crm/contact-verification";

const EVIDENCE_TYPES = [
  "contact_verify",
  "email_system_verified",
  "email_agent_verified",
] as const;

export type EmailVerificationResolveInput = {
  leadId: string;
  email: string | null | undefined;
  emailVerifiedAt: Date | string | null | undefined;
  emailSystemVerifiedAt: Date | string | null | undefined;
  method: string | null | undefined;
  override?: string | null;
  overrideAt?: Date | string | null;
  overrideValue?: string | null;
};

async function loadEvidenceRows(leadIds: string[]) {
  if (leadIds.length === 0) return [];
  return prisma.leadActivity.findMany({
    where: { leadId: { in: leadIds }, type: { in: [...EVIDENCE_TYPES] } },
    select: {
      leadId: true,
      type: true,
      body: true,
      userId: true,
      meta: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

function emailLogIds(rows: readonly { meta: unknown }[]): string[] {
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row.meta || typeof row.meta !== "object" || Array.isArray(row.meta)) {
      continue;
    }
    const id = (row.meta as { emailLogId?: unknown }).emailLogId;
    if (typeof id === "string" && id.trim()) ids.add(id.trim());
  }
  return [...ids];
}

async function loadEmailByLogId(logIds: string[]) {
  if (logIds.length === 0) return new Map<string, string | null>();
  const logs = await prisma.leadEmailLog.findMany({
    where: { id: { in: logIds } },
    select: { id: true, toEmail: true },
  });
  return new Map(logs.map((log) => [log.id, log.toEmail]));
}

export async function loadEmailVerificationEvidence(
  leadId: string,
  email: string | null | undefined,
): Promise<EmailVerificationEvidence> {
  const rows = await loadEvidenceRows([leadId]);
  return (
    evidenceByLeadId(rows, {
      emailByLeadId: new Map([[leadId, email]]),
      emailByLogId: await loadEmailByLogId(emailLogIds(rows)),
    }).get(leadId) ?? null
  );
}

function labelFor(
  input: EmailVerificationResolveInput,
  evidence: Map<string, EmailVerificationEvidence>,
): EmailVerificationTag {
  return emailVerificationTag({
    ...input,
    evidence: emailVerificationNeedsHistory(input)
      ? (evidence.get(input.leadId) ?? null)
      : null,
  });
}

/** One activity query for every list row that still needs historical proof. */
export async function resolveEmailVerificationLabels(
  inputs: EmailVerificationResolveInput[],
): Promise<Map<string, EmailVerificationTag>> {
  const leadIds = [
    ...new Set(
      inputs.filter(emailVerificationNeedsHistory).map((input) => input.leadId),
    ),
  ];
  const rows = await loadEvidenceRows(leadIds);
  const evidence = evidenceByLeadId(rows, {
    emailByLeadId: new Map(inputs.map((input) => [input.leadId, input.email])),
    emailByLogId: await loadEmailByLogId(emailLogIds(rows)),
  });
  const labels = new Map<string, EmailVerificationTag>();
  for (const input of inputs) {
    labels.set(input.leadId, labelFor(input, evidence));
  }
  return labels;
}

export async function resolveEmailVerificationLabel(
  input: EmailVerificationResolveInput,
): Promise<EmailVerificationTag> {
  const labels = await resolveEmailVerificationLabels([input]);
  return labels.get(input.leadId) ?? "Unverified";
}
