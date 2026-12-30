import { unsubscribeAllOptionalEmail } from "@/lib/communications/preference-commands";
import { prismaPreferenceCommandContext } from "@/lib/communications/prisma-preference-context";
import { prisma } from "@/lib/prisma";
import { applyPipelineAutomationOnStatusChange } from "@/lib/marketing/pipeline";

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
  source?: string;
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
  const agentInitiated = (input.source ?? "").includes("agent");
  for (const lead of leads) {
    await prisma.lead.update({
      where: { id: lead.id },
      data: { status: "UNSUBSCRIBED", statusChangedAt: now },
    });
    try {
      await applyPipelineAutomationOnStatusChange({
        workspaceId: input.workspaceId,
        leadId: lead.id,
        previousStatus: lead.status,
        nextStatus: "UNSUBSCRIBED",
      });
    } catch (error) {
      console.error("[marketing:pipeline]", error);
    }
    if (agentInitiated) continue;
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
        body: `Lead unsubscribed from optional email. Previous pipeline: ${lead.status}.`,
        meta: {
          source: "customer",
          previousStatus: lead.status,
          unsubscribeSource: input.source ?? "customer",
          dedupeKey,
        },
      },
    });
  }
}

export type UnsubscribedPipelineDecision =
  | { action: "not_eligible" }
  | { action: "already_unsubscribed" }
  | { action: "preserve_later_transition" }
  | { action: "ambiguous" }
  | {
      action: "move";
      previousStatus: string;
      unsubscribedAt: Date | null;
    };

/**
 * Reliable global evidence only. A later pipeline change is kept when the
 * unsubscribe time is known and the lead was moved after it.
 */
export function decideUnsubscribedPipeline(input: {
  status: string;
  statusChangedAt: Date;
  emailAlertsEnabled: boolean;
  suppressionAt: Date | null;
  lastOffAt: Date | null;
  lastOnAt: Date | null;
}): UnsubscribedPipelineDecision {
  const offIsCurrent =
    input.lastOffAt != null &&
    (input.lastOnAt == null || input.lastOffAt.getTime() > input.lastOnAt.getTime());
  const onIsCurrent =
    input.lastOnAt != null &&
    (input.lastOffAt == null || input.lastOnAt.getTime() > input.lastOffAt.getTime());
  const suppressed = input.suppressionAt != null;

  if (suppressed && onIsCurrent && input.emailAlertsEnabled) {
    return { action: "ambiguous" };
  }
  if (!suppressed && onIsCurrent && !input.emailAlertsEnabled) {
    return { action: "ambiguous" };
  }

  const globallyUnsubscribed = !input.emailAlertsEnabled || suppressed;
  if (!globallyUnsubscribed) return { action: "not_eligible" };
  if (input.status === "UNSUBSCRIBED") return { action: "already_unsubscribed" };

  const unsubscribedAt = offIsCurrent
    ? input.lastOffAt
    : suppressed
      ? input.suppressionAt
      : null;
  if (
    unsubscribedAt &&
    input.statusChangedAt.getTime() > unsubscribedAt.getTime()
  ) {
    return { action: "preserve_later_transition" };
  }
  return {
    action: "move",
    previousStatus: input.status,
    unsubscribedAt,
  };
}

export type UnsubscribeReconciliationCounts = {
  examined: number;
  eligible: number;
  moved: number;
  alreadyUnsubscribed: number;
  partialExcluded: number;
  ambiguousUnchanged: number;
};

/** Idempotent, tenant-scoped. Does not send email or change suppression. */
export async function reconcileGloballyUnsubscribedLeads(): Promise<UnsubscribeReconciliationCounts> {
  const leads = await prisma.lead.findMany({
    where: { customerId: { not: null }, workspaceId: { not: null } },
    select: {
      id: true,
      status: true,
      statusChangedAt: true,
      customerId: true,
      workspaceId: true,
    },
  });
  const customerIds = [
    ...new Set(
      leads
        .map((lead) => lead.customerId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const [users, suppressions, events, categoryOff] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: customerIds } },
      select: { id: true, workspaceId: true, emailAlertsEnabled: true },
    }),
    prisma.emailSuppression.findMany({
      where: {
        userId: { in: customerIds },
        scope: "CUSTOMER",
        reason: "GLOBAL_UNSUBSCRIBE",
      },
      select: { userId: true, workspaceId: true, createdAt: true },
    }),
    prisma.communicationPreferenceEvent.findMany({
      where: {
        userId: { in: customerIds },
        kind: { in: ["preference_global_email_off", "preference_global_email_on"] },
      },
      select: { userId: true, workspaceId: true, kind: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.communicationPreference.findMany({
      where: {
        userId: { in: customerIds },
        channel: "EMAIL",
        enabled: false,
      },
      select: { userId: true, workspaceId: true },
    }),
  ]);
  const usersById = new Map(users.map((user) => [user.id, user]));
  const counts: UnsubscribeReconciliationCounts = {
    examined: leads.length,
    eligible: 0,
    moved: 0,
    alreadyUnsubscribed: 0,
    partialExcluded: 0,
    ambiguousUnchanged: 0,
  };

  for (const lead of leads) {
    if (!lead.customerId || !lead.workspaceId) continue;
    const user = usersById.get(lead.customerId);
    if (!user || user.workspaceId !== lead.workspaceId) continue;
    const suppression = suppressions.find(
      (row) => row.userId === lead.customerId && row.workspaceId === lead.workspaceId,
    );
    const leadEvents = events.filter(
      (row) => row.userId === lead.customerId && row.workspaceId === lead.workspaceId,
    );
    const lastOffAt =
      [...leadEvents].reverse().find((row) => row.kind === "preference_global_email_off")
        ?.createdAt ?? null;
    const lastOnAt =
      [...leadEvents].reverse().find((row) => row.kind === "preference_global_email_on")
        ?.createdAt ?? null;
    const decision = decideUnsubscribedPipeline({
      status: lead.status,
      statusChangedAt: lead.statusChangedAt,
      emailAlertsEnabled: user.emailAlertsEnabled,
      suppressionAt: suppression?.createdAt ?? null,
      lastOffAt,
      lastOnAt,
    });
    if (decision.action === "not_eligible") {
      const partial = categoryOff.some(
        (row) => row.userId === lead.customerId && row.workspaceId === lead.workspaceId,
      );
      if (partial) counts.partialExcluded += 1;
      continue;
    }
    counts.eligible += 1;
    if (decision.action === "already_unsubscribed") {
      counts.alreadyUnsubscribed += 1;
      continue;
    }
    if (
      decision.action === "ambiguous" ||
      decision.action === "preserve_later_transition"
    ) {
      counts.ambiguousUnchanged += 1;
      continue;
    }
    const dedupeKey = `reconcile-unsubscribe:${lead.id}`;
    const existing = await prisma.leadActivity.findFirst({
      where: {
        leadId: lead.id,
        type: "unsubscribe",
        meta: { path: ["dedupeKey"], equals: dedupeKey },
      },
      select: { id: true },
    });
    const now = new Date();
    if (lead.status !== "UNSUBSCRIBED") {
      await prisma.lead.update({
        where: { id: lead.id },
        data: { status: "UNSUBSCRIBED", statusChangedAt: now },
      });
    }
    if (!existing) {
      const historical = decision.unsubscribedAt?.toISOString() ?? null;
      await prisma.leadActivity.create({
        data: {
          leadId: lead.id,
          userId: lead.customerId,
          type: "unsubscribe",
          createdAt: decision.unsubscribedAt ?? now,
          body: historical
            ? `Reconciled into Unsubscribed from an existing global unsubscribe. Previous pipeline: ${decision.previousStatus}. Original unsubscribe: ${historical}.`
            : `Reconciled into Unsubscribed from an existing global unsubscribe. Previous pipeline: ${decision.previousStatus}. Original unsubscribe date was not recorded.`,
          meta: {
            source: "reconciliation",
            previousStatus: decision.previousStatus,
            unsubscribedAt: historical,
            reconciledAt: now.toISOString(),
            dedupeKey,
          },
        },
      });
    }
    counts.moved += 1;
  }
  return counts;
}
