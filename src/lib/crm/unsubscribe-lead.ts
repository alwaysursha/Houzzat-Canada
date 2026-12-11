import { unsubscribeAllOptionalEmail } from "@/lib/communications/preference-commands";
import { prismaPreferenceCommandContext } from "@/lib/communications/prisma-preference-context";
import { prisma } from "@/lib/prisma";

/**
 * Stops optional email for this customer, then records the pipeline move.
 * Moving a lead out of Unsubscribed does not call this and does not resume email.
 */
export async function suppressOptionalEmailForLead(input: {
  leadId: string;
  customerId: string;
  workspaceId: string;
  actorUserId: string;
  previousStatus: string;
  reason?: string | null;
}): Promise<void> {
  await unsubscribeAllOptionalEmail(prismaPreferenceCommandContext(), {
    userId: input.customerId,
    workspaceId: input.workspaceId,
    source: "agent_pipeline_unsubscribed",
  });
  const existing = await prisma.leadActivity.findFirst({
    where: {
      leadId: input.leadId,
      type: "unsubscribe",
      meta: {
        path: ["dedupeKey"],
        equals: `agent-unsubscribe:${input.leadId}:${input.previousStatus}`,
      },
    },
    select: { id: true },
  });
  if (existing) return;
  await prisma.leadActivity.create({
    data: {
      leadId: input.leadId,
      userId: input.actorUserId,
      type: "unsubscribe",
      body: "Agent unsubscribed the lead from optional email.",
      meta: {
        source: "agent",
        previousStatus: input.previousStatus,
        reason: input.reason?.trim() || null,
        dedupeKey: `agent-unsubscribe:${input.leadId}:${input.previousStatus}`,
      },
    },
  });
}

/** Customer global unsubscribe moves the workspace lead. Partial category changes do not. */
export async function moveLeadsToUnsubscribed(input: {
  userId: string;
  workspaceId: string;
}): Promise<void> {
  const leads = await prisma.lead.findMany({
    where: {
      customerId: input.userId,
      workspaceId: input.workspaceId,
      status: { not: "UNSUBSCRIBED" },
    },
    select: { id: true, status: true },
  });
  const now = new Date();
  for (const lead of leads) {
    await prisma.lead.update({
      where: { id: lead.id },
      data: { status: "UNSUBSCRIBED", statusChangedAt: now },
    });
    const dedupeKey = `customer-unsubscribe:${lead.id}:${lead.status}`;
    const existing = await prisma.leadActivity.findFirst({
      where: {
        leadId: lead.id,
        type: "unsubscribe",
        meta: { path: ["dedupeKey"], equals: dedupeKey },
      },
      select: { id: true },
    });
    if (existing) continue;
    await prisma.leadActivity.create({
      data: {
        leadId: lead.id,
        userId: input.userId,
        type: "unsubscribe",
        body: "Lead unsubscribed from optional email.",
        meta: {
          source: "customer",
          previousStatus: lead.status,
          dedupeKey,
        },
      },
    });
  }
}
