import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { userIsTechnicalStaff } from "@/lib/technical-support/credentials";

/**
 * One timeline row per dedupe key. Retries and email resends do not insert again.
 * Never pass OTP codes or verification tokens in meta.
 */
export async function recordLeadActivityOnce(input: {
  leadId: string;
  userId?: string | null;
  type: string;
  body: string;
  dedupeKey: string;
  meta?: Record<string, unknown>;
  createdAt?: Date;
}): Promise<{ id: string; created: boolean }> {
  if (input.userId && (await userIsTechnicalStaff(input.userId))) {
    return { id: "", created: false };
  }
  const existing = await prisma.leadActivity.findFirst({
    where: {
      leadId: input.leadId,
      type: input.type,
      meta: { path: ["dedupeKey"], equals: input.dedupeKey },
    },
    select: { id: true },
  });
  if (existing) return { id: existing.id, created: false };

  const meta: Record<string, unknown> = {
    ...(input.meta ?? {}),
    dedupeKey: input.dedupeKey,
  };
  const row = await prisma.leadActivity.create({
    data: {
      leadId: input.leadId,
      userId: input.userId ?? null,
      type: input.type,
      body: input.body,
      meta: meta as Prisma.InputJsonValue,
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
    },
    select: { id: true },
  });
  return { id: row.id, created: true };
}

export async function leadIdForCustomer(
  customerId: string,
): Promise<{ id: string; workspaceId: string | null } | null> {
  return prisma.lead.findFirst({
    where: { customerId },
    orderBy: { createdAt: "desc" },
    select: { id: true, workspaceId: true },
  });
}
