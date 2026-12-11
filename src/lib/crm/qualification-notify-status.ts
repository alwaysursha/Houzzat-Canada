import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type QualificationEmailNotice =
  | "submitted_to_provider"
  | "failed"
  | "skipped";

/** Provider acceptance is not inbox delivery. */
export function qualificationEmailStatusLine(
  status: QualificationEmailNotice,
): string {
  switch (status) {
    case "submitted_to_provider":
      return "Qualification email submitted to the email provider. Delivery is not confirmed.";
    case "failed":
      return "Qualification email was not accepted by the email provider.";
    case "skipped":
      return "Qualification email was not sent.";
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

export function qualificationBodyWithEmailStatus(
  body: string,
  status: QualificationEmailNotice,
): string {
  const line = qualificationEmailStatusLine(status);
  const kept = body
    .split("\n")
    .filter((row) => !row.startsWith("Qualification email "))
    .join("\n")
    .trimEnd();
  if (kept.includes(line)) return kept;
  return kept ? `${kept}\n${line}` : line;
}

/**
 * Updates the existing qualification submission activity. Does not insert
 * another qualification event when the email is retried.
 */
export async function attachQualificationEmailStatus(input: {
  leadId: string;
  status: QualificationEmailNotice;
}): Promise<void> {
  const dedupeKey = `qualification-completed:${input.leadId}`;
  const existing = await prisma.leadActivity.findFirst({
    where: {
      leadId: input.leadId,
      type: "qualification_completed",
      meta: { path: ["dedupeKey"], equals: dedupeKey },
    },
    select: { id: true, body: true, meta: true },
  });
  if (!existing) return;
  const meta =
    existing.meta && typeof existing.meta === "object" && !Array.isArray(existing.meta)
      ? (existing.meta as Record<string, unknown>)
      : {};
  if (meta.emailNotification === input.status) return;
  const nextMeta: Record<string, unknown> = {
    ...meta,
    emailNotification: input.status,
  };
  await prisma.leadActivity.update({
    where: { id: existing.id },
    data: {
      body: qualificationBodyWithEmailStatus(existing.body ?? "", input.status),
      meta: nextMeta as Prisma.InputJsonValue,
    },
  });
}
