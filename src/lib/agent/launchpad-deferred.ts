import { cache } from "react";
import type { LeadStatus } from "@prisma/client";
import type { AgentOrgContext } from "@/lib/agent";
import { leadScopeWhere } from "@/lib/agent";
import { leadWhereForDesk } from "@/lib/crm-read-scope";
import { computeHotnessMap, ONLINE_MS } from "@/lib/agent/hotness";
import { displayedCrmClassification } from "@/lib/agent/lead-classification";
import {
  AGENT_INBOX_PAGE_MAX,
  createPrismaAgentInboxListDb,
  listAgentInboxConversations,
} from "@/lib/conversations/agent-inbox-list";
import { prisma } from "@/lib/prisma";

/** Recent responses only — enough for a Launchpad avg, not a full history scan. */
const RESPONSE_SAMPLE = 150;
const HOT_CANDIDATE_TAKE = 30;
const INTELLIGENCE_CANDIDATE_TAKE = 150;
const ONLINE_LEADS_TAKE = 40;
const CONTACT_REQUESTED_TAKE = 24;
const UNREAD_MESSAGES_PREVIEW_TAKE = 12;

export type LaunchpadUnreadMessage = {
  conversationId: string;
  leadId: string;
  displayName: string;
  preview: string | null;
  channel: string | null;
  unreadCount: number;
  lastMessageAt: string;
};

export async function loadLaunchpadAvgResponseMins(input: {
  ctx: AgentOrgContext;
  focusAgentId: string | null;
}): Promise<number> {
  const respondedLeads = await prisma.lead.findMany({
    where: {
      ...leadWhereForDesk(input.ctx, input.focusAgentId),
      firstRespondedAt: { not: null },
      ...(!input.focusAgentId && input.ctx.canSeeTeamLeads
        ? { assignedAgentId: { not: null } }
        : {}),
    },
    select: { createdAt: true, firstRespondedAt: true },
    orderBy: { firstRespondedAt: "desc" },
    take: RESPONSE_SAMPLE,
  });

  const mins = respondedLeads
    .map((l) => {
      if (!l.firstRespondedAt) return null;
      const value =
        (l.firstRespondedAt.getTime() - l.createdAt.getTime()) / 60_000;
      return value >= 0 ? value : null;
    })
    .filter((n): n is number => n != null);

  if (mins.length === 0) return 0;
  return Math.round(mins.reduce((sum, n) => sum + n, 0) / mins.length);
}

export async function loadLaunchpadOnlineLeads(input: {
  ctx: AgentOrgContext;
  deskView: "mine" | "team";
  focusAgentId: string | null;
}) {
  const since = new Date(Date.now() - ONLINE_MS);

  const onlineLeadsRaw = await prisma.lead.findMany({
    where: {
      ...leadScopeWhere(input.ctx, input.deskView),
      customer: {
        siteVisitors: {
          some: {
            lastSeenAt: { gte: since },
          },
        },
      },
      ...(input.focusAgentId
        ? { assignedAgentId: input.focusAgentId }
        : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: ONLINE_LEADS_TAKE,
    select: {
      id: true,
      status: true,
      customerId: true,
      score: true,
      createdAt: true,
      firstRespondedAt: true,
      customer: { select: { name: true, email: true } },
    },
  });

  if (onlineLeadsRaw.length === 0) return [];

  const onlineHotMap = await computeHotnessMap(
    onlineLeadsRaw.map((l) => ({
      id: l.id,
      customerId: l.customerId,
      status: l.status,
      score: l.score,
      createdAt: l.createdAt,
      firstRespondedAt: l.firstRespondedAt,
    })),
  );

  return onlineLeadsRaw
    .map((l) => {
      const hot = onlineHotMap.get(l.id);
      return {
        id: l.id,
        status: l.status,
        customer: l.customer,
        lastSeenAt: hot?.lastSeenAt?.toISOString() ?? null,
        isOnline: hot?.isOnline ?? true,
      };
    })
    .filter((l) => l.isOnline)
    .sort((a, b) => {
      const at = a.lastSeenAt ? new Date(a.lastSeenAt).getTime() : 0;
      const bt = b.lastSeenAt ? new Date(b.lastSeenAt).getTime() : 0;
      return bt - at;
    });
}

/**
 * Unread SMS + Chat for the signed-in agent (assigned-to-me inbox).
 * Same Conversation unread rules as /agent/chats.
 */
export async function loadLaunchpadUnreadMessages(ctx: AgentOrgContext): Promise<{
  unreadMessageCount: number;
  unreadConversationCount: number;
  messages: LaunchpadUnreadMessage[];
}> {
  const result = await listAgentInboxConversations(
    createPrismaAgentInboxListDb(prisma),
    ctx,
    {
      q: null,
      filter: "unread",
      limit: AGENT_INBOX_PAGE_MAX,
      cursor: null,
    },
  );

  const unreadMessageCount = result.conversations.reduce(
    (sum, row) => sum + row.unread.count,
    0,
  );

  return {
    unreadMessageCount,
    unreadConversationCount: result.conversations.length,
    messages: result.conversations
      .slice(0, UNREAD_MESSAGES_PREVIEW_TAKE)
      .map((row) => ({
        conversationId: row.conversationId,
        leadId: row.leadId,
        displayName: row.lead.displayName,
        preview: row.latestMessage?.preview ?? null,
        channel: row.latestMessage?.channel ?? null,
        unreadCount: row.unread.count,
        lastMessageAt: row.lastMessageAt,
      })),
  };
}

/** Request-cached so Hot card + Quick Modules share one hotness pass (same ctx ref). */
export const loadLaunchpadHotLeads = cache(async function loadLaunchpadHotLeads(
  ctx: AgentOrgContext,
  focusAgentId?: string | null,
) {
  const recentLeads = await prisma.lead.findMany({
    where:
      focusAgentId === undefined
        ? leadScopeWhere(ctx, ctx.canSeeTeamLeads ? "team" : "mine")
        : leadWhereForDesk(ctx, focusAgentId),
    orderBy: { updatedAt: "desc" },
    take: HOT_CANDIDATE_TAKE,
    select: {
      id: true,
      status: true,
      customerId: true,
      score: true,
      createdAt: true,
      firstRespondedAt: true,
      customer: { select: { name: true, email: true } },
    },
  });

  const hotMap = await computeHotnessMap(
    recentLeads.map((l) => ({
      id: l.id,
      customerId: l.customerId,
      status: l.status,
      score: l.score,
      createdAt: l.createdAt,
      firstRespondedAt: l.firstRespondedAt,
    })),
  );

  const hotLeads = recentLeads
    .filter((l) => hotMap.get(l.id)?.classification === "HOT")
    .slice(0, 40)
    .map((l) => ({
      id: l.id,
      status: l.status,
      customer: l.customer
        ? { name: l.customer.name, email: l.customer.email }
        : null,
      meta: `Score ${hotMap.get(l.id)?.hotness ?? 0}`,
    }));

  return { hotCount: hotLeads.length, hotLeads, hotMap };
});

export type LaunchpadIntelligenceLead = {
  id: string;
  name: string;
  classification: string;
  hotness: number;
  followUpUrgency: number;
  action: string;
};

export type LaunchpadLeadIntelligence = {
  hotCount: number;
  warmCount: number;
  coldCount: number;
  reactivatedCount: number;
  insufficientCount: number;
  priorityFollowUps: LaunchpadIntelligenceLead[];
};

/** Compact desk intelligence counts + priority follow-ups. Reuses computeHotnessMap. */
export const loadLaunchpadLeadIntelligence = cache(
  async function loadLaunchpadLeadIntelligence(
    ctx: AgentOrgContext,
    focusAgentId?: string | null,
  ): Promise<LaunchpadLeadIntelligence> {
    const recentLeads = await prisma.lead.findMany({
      where:
        focusAgentId === undefined
          ? leadScopeWhere(ctx, ctx.canSeeTeamLeads ? "team" : "mine")
          : leadWhereForDesk(ctx, focusAgentId),
      orderBy: { updatedAt: "desc" },
      take: INTELLIGENCE_CANDIDATE_TAKE,
      select: {
        id: true,
        status: true,
        customerId: true,
        score: true,
        createdAt: true,
        firstRespondedAt: true,
        workspaceId: true,
        source: true,
        inquiryTag: true,
        intent: true,
        isBuyer: true,
        isSeller: true,
        prospectName: true,
        customer: { select: { name: true, email: true } },
      },
    });

    const hotMap = await computeHotnessMap(
      recentLeads.map((l) => ({
        id: l.id,
        customerId: l.customerId,
        status: l.status,
        score: l.score,
        createdAt: l.createdAt,
        firstRespondedAt: l.firstRespondedAt,
        workspaceId: l.workspaceId,
        source: l.source,
        inquiryTag: l.inquiryTag,
        intent: l.intent,
        isBuyer: l.isBuyer,
        isSeller: l.isSeller,
      })),
    );

    let hotCount = 0;
    let warmCount = 0;
    let coldCount = 0;
    let reactivatedCount = 0;
    let insufficientCount = 0;
    const ranked: LaunchpadIntelligenceLead[] = [];

    for (const lead of recentLeads) {
      const hot = hotMap.get(lead.id);
      if (!hot) continue;
      switch (hot.classification) {
        case "HOT":
          hotCount += 1;
          break;
        case "WARM":
          warmCount += 1;
          break;
        case "COLD":
          coldCount += 1;
          break;
        case "INSUFFICIENT":
          insufficientCount += 1;
          break;
        default: {
          const unreachable: never = hot.classification;
          void unreachable;
        }
      }
      if (hot.reactivated) reactivatedCount += 1;
      ranked.push({
        id: lead.id,
        name:
          lead.customer?.name?.trim() ||
          lead.customer?.email ||
          lead.prospectName ||
          "Lead",
        classification: hot.classification,
        hotness: hot.hotness,
        followUpUrgency: hot.followUpUrgency,
        action: hot.recommendedActions[0] ?? "Review this lead",
      });
    }

    ranked.sort((a, b) => {
      if (b.followUpUrgency !== a.followUpUrgency) {
        return b.followUpUrgency - a.followUpUrgency;
      }
      return b.hotness - a.hotness;
    });

    return {
      hotCount,
      warmCount,
      coldCount,
      reactivatedCount,
      insufficientCount,
      priorityFollowUps: ranked
        .filter((row) => row.followUpUrgency >= 25)
        .slice(0, 5),
    };
  },
);

export async function loadLaunchpadContactRequested(input: {
  ctx: AgentOrgContext;
  focusAgentId: string | null;
}) {
  const contactRequestedStatuses = [
    "NEW_LEAD",
    "ATTEMPTED_CONTACT",
    "CONTACTED",
  ] as LeadStatus[];
  const scopeTeam = leadScopeWhere(
    input.ctx,
    input.ctx.canSeeTeamLeads ? "team" : "mine",
  );

  const contactRequested = await prisma.lead.findMany({
    where: {
      ...scopeTeam,
      status: { in: contactRequestedStatuses },
      inquiryTag: null,
      ...(input.focusAgentId
        ? { assignedAgentId: input.focusAgentId }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: CONTACT_REQUESTED_TAKE,
    include: {
      customer: {
        select: {
          name: true,
          email: true,
          phone: true,
          emailVerified: true,
          createdAt: true,
        },
      },
    },
  });

  const hotMap = await computeHotnessMap(
    contactRequested.map((l) => ({
      id: l.id,
      customerId: l.customerId,
      status: l.status,
      score: l.score,
      createdAt: l.createdAt,
      firstRespondedAt: l.firstRespondedAt,
    })),
  );

  return contactRequested.map((lead) => {
    const hot = hotMap.get(lead.id);
    return {
      id: lead.id,
      source: lead.source,
      status: lead.status,
      notes: lead.notes,
      listingMls: lead.listingMls,
      inquiryTag: lead.inquiryTag,
      createdAt: lead.createdAt.toISOString(),
      customer: lead.customer
        ? {
            name: lead.customer.name,
            email: lead.customer.email,
            phone: lead.customer.phone,
            ...displayedCrmClassification(lead),
            emailVerified: Boolean(lead.customer.emailVerified),
            createdAt: lead.customer.createdAt.toISOString(),
          }
        : null,
      isOnline: hot?.isOnline,
      binge: hot?.binge,
    };
  });
}
