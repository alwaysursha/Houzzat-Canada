import { prisma } from "@/lib/prisma";
import {
  emailVerificationTag,
  historicalEmailEvidence,
  type EmailVerificationEvidence,
  type EmailVerificationTag,
} from "@/lib/crm/contact-verification";

const EVIDENCE_TYPES = [
  "contact_verify",
  "email_system_verified",
  "email_agent_verified",
] as const;

export async function loadEmailVerificationEvidence(
  leadId: string,
): Promise<EmailVerificationEvidence> {
  const rows = await prisma.leadActivity.findMany({
    where: { leadId, type: { in: [...EVIDENCE_TYPES] } },
    select: { type: true, body: true, userId: true, meta: true },
    orderBy: { createdAt: "desc" },
    take: 40,
  });
  return historicalEmailEvidence(rows);
}

export async function resolveEmailVerificationLabel(input: {
  leadId: string;
  email: string | null | undefined;
  emailVerifiedAt: Date | string | null | undefined;
  emailSystemVerifiedAt: Date | string | null | undefined;
  method: string | null | undefined;
  override?: string | null;
  overrideAt?: Date | string | null;
  overrideValue?: string | null;
}): Promise<EmailVerificationTag> {
  const needsHistory =
    Boolean(input.email?.trim()) &&
    !input.override &&
    Boolean(input.emailVerifiedAt) &&
    !input.emailSystemVerifiedAt &&
    input.method !== "SYSTEM" &&
    input.method !== "AGENT";
  const evidence = needsHistory
    ? await loadEmailVerificationEvidence(input.leadId)
    : null;
  return emailVerificationTag({ ...input, evidence });
}
