import type { MarketingStepChannel, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { MarketingHistoryKind } from "@/lib/marketing/types";

export async function recordMarketingHistory(input: {
  workspaceId: string;
  kind: MarketingHistoryKind;
  summary: string;
  campaignId?: string | null;
  enrollmentId?: string | null;
  deliveryId?: string | null;
  leadId?: string | null;
  channel?: MarketingStepChannel | null;
  db?: Prisma.TransactionClient | typeof prisma;
}): Promise<void> {
  const db = input.db ?? prisma;
  await db.marketingHistoryEvent.create({
    data: {
      workspaceId: input.workspaceId,
      kind: input.kind,
      summary: input.summary,
      campaignId: input.campaignId ?? null,
      enrollmentId: input.enrollmentId ?? null,
      deliveryId: input.deliveryId ?? null,
      leadId: input.leadId ?? null,
      channel: input.channel ?? null,
    },
  });
}
