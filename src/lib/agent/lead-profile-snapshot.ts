import type { AgentOrgContext } from "@/lib/agent";
import { buyerIntentFromSavedSearches, type BuyerIntentSnapshot } from "@/lib/agent/buyer-intent";
import {
  computeHotness,
  serializeHotness,
  type HotnessSnapshot,
} from "@/lib/agent/hotness";
import {
  FIRST_PAINT_TIMELINE_DAYS,
  loadPagedLeadTimeline,
  type LeadTimelinePage,
} from "@/lib/agent/lead-profile-timeline";
import { canUseCustomerScopedSignals } from "@/lib/agent/lead-intelligence";
import {
  loadLeadSummary,
  type LeadProfileShell,
} from "@/lib/agent/lead-summary";
import { prisma } from "@/lib/prisma";

export type LeadProfileHot = {
  hotness: number;
  views24h: number;
  distinctListings24h: number;
  isOnline: boolean;
  binge: boolean;
  lastSeenAt: string | null;
  slaHoursOpen: number | null;
  classification?: "HOT" | "WARM" | "COLD" | "INSUFFICIENT";
  reactivated?: boolean;
  followUpUrgency?: number;
  reasons?: Array<{ key: string; label: string; points: number }>;
  recommendedActions?: string[];
  recentEngagement?: string[];
};

export type LeadProfileSnapshot = LeadProfileShell & {
  stats: {
    emails: number;
    alerts: number;
    saves: number;
    savedSearches: number;
  };
  hot: LeadProfileHot;
  lookingFor: BuyerIntentSnapshot;
  timeline: LeadTimelinePage;
  nextReminder: { title: string; dueAt: string } | null;
  timelineWindowDays: number;
};

function serializeHot(hot: HotnessSnapshot): LeadProfileHot {
  return serializeHotness(hot);
}

async function loadFirstPaintSignals(input: {
  leadId: string;
  customerId: string | null;
  status: string;
  score: number;
  createdAt: Date;
  firstRespondedAt: Date | null;
  customerName: string | null;
  savedSearchQuery: unknown;
  savedSearchName: string | null;
  workspaceId?: string | null;
  source?: string | null;
  inquiryTag?: string | null;
  intent?: string | null;
  isBuyer?: boolean | null;
  isSeller?: boolean | null;
}): Promise<{
  stats: LeadProfileSnapshot["stats"];
  hot: LeadProfileHot;
  lookingFor: BuyerIntentSnapshot;
  nextReminder: LeadProfileSnapshot["nextReminder"];
}> {
  const customerId = input.customerId;
  const customer = customerId
    ? await prisma.user.findUnique({
        where: { id: customerId },
        select: { workspaceId: true },
      })
    : null;
  const allowCustomerSignals = Boolean(
    customerId &&
      canUseCustomerScopedSignals({
        leadWorkspaceId: input.workspaceId,
        customerWorkspaceId: customer?.workspaceId,
      }),
  );

  const [emailCount, alertCount, saveCount, searchCount, nextTask, hot] =
    await Promise.all([
      prisma.leadEmailLog.count({ where: { leadId: input.leadId } }),
      allowCustomerSignals && customerId
        ? prisma.customerAlert.count({ where: { userId: customerId } })
        : Promise.resolve(0),
      allowCustomerSignals && customerId
        ? prisma.savedListing.count({ where: { userId: customerId } })
        : Promise.resolve(0),
      allowCustomerSignals && customerId
        ? prisma.savedSearch.count({ where: { userId: customerId } })
        : Promise.resolve(0),
      prisma.agentTask.findFirst({
        where: { leadId: input.leadId, status: "OPEN" },
        orderBy: { dueAt: "asc" },
        select: { title: true, dueAt: true },
      }),
      computeHotness({
        leadId: input.leadId,
        customerId,
        status: input.status,
        score: input.score,
        createdAt: input.createdAt,
        firstRespondedAt: input.firstRespondedAt,
        workspaceId: input.workspaceId,
        source: input.source,
        inquiryTag: input.inquiryTag,
        intent: input.intent,
        isBuyer: input.isBuyer,
        isSeller: input.isSeller,
      }),
    ]);

  const lookingFor = buyerIntentFromSavedSearches({
    customerName: input.customerName,
    savedSearches:
      input.savedSearchName || input.savedSearchQuery
        ? [{ name: input.savedSearchName || "Saved search", query: input.savedSearchQuery }]
        : [],
  });

  return {
    stats: {
      emails: emailCount,
      alerts: alertCount,
      saves: saveCount,
      savedSearches: searchCount,
    },
    hot: serializeHot(hot),
    lookingFor,
    nextReminder: nextTask
      ? { title: nextTask.title, dueAt: nextTask.dueAt.toISOString() }
      : null,
  };
}

export async function loadLeadProfileSnapshot(
  ctx: AgentOrgContext,
  leadId: string,
): Promise<LeadProfileSnapshot | null> {
  const shell = await loadLeadSummary(ctx, leadId);
  if (!shell) return null;
  const customerId = shell.lead.customer?.id ?? null;

  const [signals, timeline] = await Promise.all([
    loadFirstPaintSignals({
      leadId,
      customerId,
      status: shell.lead.status,
      score: shell.lead.score,
      createdAt: new Date(shell.lead.createdAt),
      firstRespondedAt: shell.lead.firstRespondedAt
        ? new Date(shell.lead.firstRespondedAt)
        : null,
      customerName: shell.lead.customer?.name ?? null,
      savedSearchQuery: shell.savedSearchQuery,
      savedSearchName: shell.savedSearchLabel,
      workspaceId: shell.lead.workspaceId,
      source: shell.lead.source,
      inquiryTag: shell.lead.inquiryTag,
      isBuyer: shell.lead.customer?.isBuyer ?? null,
      isSeller: shell.lead.customer?.isSeller ?? null,
    }),
    loadPagedLeadTimeline({
      leadId,
      customerId,
      scope: "recent",
    }),
  ]);

  return {
    ...shell,
    stats: signals.stats,
    hot: signals.hot,
    lookingFor: signals.lookingFor,
    timeline,
    nextReminder: signals.nextReminder,
    timelineWindowDays: FIRST_PAINT_TIMELINE_DAYS,
  };
}
