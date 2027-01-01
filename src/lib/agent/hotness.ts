import { prisma } from "@/lib/prisma";
import { cache } from "react";
import { CUSTOMER_INQUIRY_SOURCES } from "@/lib/agent/inquiry-sources";
import {
  EMPTY_INTELLIGENCE_SIGNALS,
  canUseCustomerScopedSignals,
  isScannerEmailOpen,
  scoreLeadIntelligence,
  type LeadIntelligenceClass,
  type LeadIntelligenceReason,
  type LeadIntelligenceSide,
} from "@/lib/agent/lead-intelligence";

/** Presence window used for ONLINE badge + Online Leads desk. */
export const ONLINE_MS = 3 * 60 * 1000;
/** Hotness view window — matches views24h / distinctListings24h score inputs. */
export const HOT_VIEW_WINDOW_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const PASSIVE_SIGNAL_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
/** Look back for last non-heartbeat activity when batching. */
const LAST_EVENT_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;
const CRM_SIGNAL_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Cap on (userId, mlsNumber) groups returned for hotness.
 * Scoring saturates at ~14 views (+40) and ~4 distinct MLS (+30 / binge at 3),
 * so thousands of raw re-views never change rank once groups cover the cohort.
 * Hard ceiling keeps Worker memory flat if a cohort binge-views many MLS.
 */
export const HOT_VIEW_GROUP_TAKE = 2_500;

/**
 * Signed-in users with a site session (or visitor) heartbeat in the ONLINE window.
 * Heartbeats only fire on the consumer site (not /agent or /admin).
 */
export async function findOnlineUserIds(): Promise<string[]> {
  const since = new Date(Date.now() - ONLINE_MS);
  const visitors = await prisma.siteVisitor.findMany({
    where: {
      userId: { not: null },
      lastSeenAt: { gte: since },
    },
    select: { userId: true },
    take: 500,
  });
  return [
    ...new Set(
      visitors
        .map((v) => v.userId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
}

export type HotnessSnapshot = {
  hotness: number;
  views24h: number;
  distinctListings24h: number;
  isOnline: boolean;
  lastSeenAt: Date | null;
  binge: boolean;
  slaHoursOpen: number | null;
  classification: LeadIntelligenceClass;
  reactivated: boolean;
  followUpUrgency: number;
  reasons: LeadIntelligenceReason[];
  recommendedActions: string[];
  recentEngagement: string[];
  side: LeadIntelligenceSide;
};

export type HotLeadInput = {
  leadId: string;
  customerId: string | null;
  status: string;
  score: number;
  createdAt: Date;
  firstRespondedAt: Date | null;
  workspaceId?: string | null;
  source?: string | null;
  inquiryTag?: string | null;
  intent?: string | null;
  isBuyer?: boolean | null;
  isSeller?: boolean | null;
};

export type HotnessMapLead = {
  id: string;
  customerId: string | null;
  status: string;
  score: number;
  createdAt: Date;
  firstRespondedAt: Date | null;
  workspaceId?: string | null;
  source?: string | null;
  inquiryTag?: string | null;
  intent?: string | null;
  isBuyer?: boolean | null;
  isSeller?: boolean | null;
};

type CrmLeadSignals = {
  inquiryCount: number;
  inboundCount: number;
  lastInboundAt: Date | null;
  unansweredInbound: boolean;
  viewingRequest: boolean;
  appointmentRequest: boolean;
  emailClicks: number;
  emailOpens: number;
  overdueTask: boolean;
  sellerValuation: boolean;
  lastCrmAt: Date | null;
};

const EMPTY_CRM_SIGNALS: CrmLeadSignals = {
  inquiryCount: 0,
  inboundCount: 0,
  lastInboundAt: null,
  unansweredInbound: false,
  viewingRequest: false,
  appointmentRequest: false,
  emailClicks: 0,
  emailOpens: 0,
  overdueTask: false,
  sellerValuation: false,
  lastCrmAt: null,
};

function laterDate(a: Date | null, b: Date | null): Date | null {
  if (a && b) return a > b ? a : b;
  return a ?? b;
}

function scoreHotness(
  input: HotLeadInput,
  signals: {
    views24h: number;
    distinctListings24h: number;
    lastSeenAt: Date | null;
    views7d?: number;
    distinctListings7d?: number;
    saves?: number;
    searches?: number;
    monitors?: number;
    lastMeaningfulAt?: Date | null;
    previousMeaningfulAt?: Date | null;
  },
  crm: CrmLeadSignals = EMPTY_CRM_SIGNALS,
  now: Date = new Date(),
): HotnessSnapshot {
  const isOnline = Boolean(
    signals.lastSeenAt &&
      now.getTime() - signals.lastSeenAt.getTime() < ONLINE_MS,
  );
  const binge = signals.distinctListings24h >= 3;
  const intelligence = scoreLeadIntelligence(
    {
      status: input.status,
      score: input.score,
      createdAt: input.createdAt,
      firstRespondedAt: input.firstRespondedAt,
      source: input.source,
      inquiryTag: input.inquiryTag,
      intent: input.intent,
      isBuyer: input.isBuyer,
      isSeller: input.isSeller,
      hasConsumerAccount: Boolean(input.customerId),
    },
    {
      ...EMPTY_INTELLIGENCE_SIGNALS,
      views24h: signals.views24h,
      distinctListings24h: signals.distinctListings24h,
      views7d: signals.views7d ?? signals.views24h,
      distinctListings7d: signals.distinctListings7d ?? signals.distinctListings24h,
      saves: signals.saves ?? 0,
      searches: signals.searches ?? 0,
      monitors: signals.monitors ?? 0,
      lastSeenAt: signals.lastSeenAt,
      lastMeaningfulAt: signals.lastMeaningfulAt ?? signals.lastSeenAt,
      previousMeaningfulAt: signals.previousMeaningfulAt ?? null,
      inquiryCount: crm.inquiryCount,
      inboundCount: crm.inboundCount,
      lastInboundAt: crm.lastInboundAt,
      unansweredInbound: crm.unansweredInbound,
      viewingRequest: crm.viewingRequest,
      appointmentRequest: crm.appointmentRequest,
      emailClicks: crm.emailClicks,
      emailOpens: crm.emailOpens,
      overdueTask: crm.overdueTask,
      sellerValuation: crm.sellerValuation,
    },
    now,
  );

  let slaHoursOpen: number | null = null;
  if (input.status === "NEW_LEAD" && !input.firstRespondedAt) {
    slaHoursOpen =
      (now.getTime() - input.createdAt.getTime()) / (60 * 60 * 1000);
  }

  return {
    hotness: intelligence.engagement,
    views24h: signals.views24h,
    distinctListings24h: signals.distinctListings24h,
    isOnline,
    lastSeenAt: signals.lastSeenAt,
    binge,
    slaHoursOpen,
    classification: intelligence.classification,
    reactivated: intelligence.reactivated,
    followUpUrgency: intelligence.followUpUrgency,
    reasons: intelligence.reasons,
    recommendedActions: intelligence.recommendedActions,
    recentEngagement: intelligence.recentEngagement,
    side: intelligence.side,
  };
}

/**
 * Collapse listingView groups into per-user view counts + distinct MLS sets.
 * Exported for focused self-tests (same math as computeHotnessMap aggregation).
 */
export function accumulateViewGroups(
  groups: Array<{
    userId: string | null;
    mlsNumber: string;
    _count: { _all: number };
  }>,
): Map<string, { count: number; mls: Set<string> }> {
  const viewsByUser = new Map<string, { count: number; mls: Set<string> }>();
  for (const row of groups) {
    if (!row.userId) continue;
    const bucket = viewsByUser.get(row.userId) ?? {
      count: 0,
      mls: new Set<string>(),
    };
    bucket.count += row._count._all;
    bucket.mls.add(row.mlsNumber);
    viewsByUser.set(row.userId, bucket);
  }
  return viewsByUser;
}

export function hotnessFromSignals(
  input: HotLeadInput,
  signals: {
    views24h: number;
    distinctListings24h: number;
    lastSeenAt: Date | null;
  },
  now: Date = new Date(),
): HotnessSnapshot {
  return scoreHotness(input, signals, EMPTY_CRM_SIGNALS, now);
}

/** Lead quality / urgency signals for a single lead (profile popup). */
export async function computeHotness(
  input: HotLeadInput,
): Promise<HotnessSnapshot> {
  const map = await computeHotnessMap([
    {
      id: input.leadId,
      customerId: input.customerId,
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
    },
  ]);
  return (
    map.get(input.leadId) ??
    scoreHotness(input, {
      views24h: 0,
      distinctListings24h: 0,
      lastSeenAt: null,
    })
  );
}

export type CustomerActivitySignals = {
  views24h: number;
  distinctListings24h: number;
  views7d: number;
  distinctListings7d: number;
  saves: number;
  searches: number;
  monitors: number;
  lastSeenAt: Date | null;
  lastMeaningfulAt: Date | null;
  previousMeaningfulAt: Date | null;
};

const EMPTY_CUSTOMER_SIGNALS: CustomerActivitySignals = {
  views24h: 0,
  distinctListings24h: 0,
  views7d: 0,
  distinctListings7d: 0,
  saves: 0,
  searches: 0,
  monitors: 0,
  lastSeenAt: null,
  lastMeaningfulAt: null,
  previousMeaningfulAt: null,
};

/**
 * Request-scoped loader for customer activity signals.
 * Takes a normalized (sorted, deduplicated) comma-delimited string of customer IDs as cache key.
 * Deduplicates concurrent and sequential hotness activity passes across all deferred panels within the same request.
 */
export const loadRequestScopedCustomerSignals = cache(
  async function loadRequestScopedCustomerSignals(
    normalizedCustomerIdsKey: string,
  ): Promise<Map<string, CustomerActivitySignals>> {
    const resultMap = new Map<string, CustomerActivitySignals>();
    if (!normalizedCustomerIdsKey) return resultMap;

    const customerIds = normalizedCustomerIdsKey.split(",").filter(Boolean);
    if (customerIds.length === 0) return resultMap;

    const viewSince = new Date(Date.now() - HOT_VIEW_WINDOW_MS);
    const weekSince = new Date(Date.now() - WEEK_MS);
    const eventSince = new Date(Date.now() - LAST_EVENT_WINDOW_MS);
    const quietBefore = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    const passiveSince = new Date(Date.now() - PASSIVE_SIGNAL_WINDOW_MS);

    const [
      viewGroups24h,
      viewGroups7d,
      events,
      visitors,
      saveGroups,
      searchGroups,
      propertyGroups,
      areaGroups,
    ] = await Promise.all([
      prisma.listingView.groupBy({
        by: ["userId", "mlsNumber"],
        where: {
          userId: { in: customerIds },
          createdAt: { gte: viewSince },
        },
        _count: { _all: true },
        orderBy: { _count: { userId: "desc" } },
        take: HOT_VIEW_GROUP_TAKE,
      }),
      prisma.listingView.groupBy({
        by: ["userId", "mlsNumber"],
        where: {
          userId: { in: customerIds },
          createdAt: { gte: weekSince },
        },
        _count: { _all: true },
        orderBy: { _count: { userId: "desc" } },
        take: HOT_VIEW_GROUP_TAKE,
      }),
      prisma.activityEvent.findMany({
        where: {
          userId: { in: customerIds },
          type: { not: "HEARTBEAT" },
          createdAt: { gte: eventSince },
        },
        select: { userId: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: Math.min(Math.max(customerIds.length * 8, 80), 4000),
      }),
      prisma.siteVisitor.findMany({
        where: { userId: { in: customerIds } },
        select: {
          userId: true,
          sessions: {
            orderBy: { lastSeenAt: "desc" },
            take: 1,
            select: { lastSeenAt: true },
          },
        },
        take: Math.min(Math.max(customerIds.length, 50), 500),
      }),
      prisma.savedListing.groupBy({
        by: ["userId"],
        where: { userId: { in: customerIds }, createdAt: { gte: passiveSince } },
        _count: { _all: true },
      }),
      prisma.savedSearch.groupBy({
        by: ["userId"],
        where: { userId: { in: customerIds }, createdAt: { gte: passiveSince } },
        _count: { _all: true },
      }),
      prisma.propertyMonitor.groupBy({
        by: ["userId"],
        where: { userId: { in: customerIds }, createdAt: { gte: passiveSince } },
        _count: { _all: true },
      }),
      prisma.areaMonitor.groupBy({
        by: ["userId"],
        where: { userId: { in: customerIds }, createdAt: { gte: passiveSince } },
        _count: { _all: true },
      }),
    ]);

    const views24hByUser = accumulateViewGroups(viewGroups24h);
    const views7dByUser = accumulateViewGroups(viewGroups7d);
    const lastEventByUser = new Map<string, Date>();
    const previousEventByUser = new Map<string, Date>();
    const lastSessionByUser = new Map<string, Date>();
    const savesByUser = new Map(saveGroups.map((row) => [row.userId, row._count._all]));
    const searchesByUser = new Map(searchGroups.map((row) => [row.userId, row._count._all]));
    const monitorsByUser = new Map<string, number>();
    for (const row of propertyGroups) {
      monitorsByUser.set(row.userId, (monitorsByUser.get(row.userId) ?? 0) + row._count._all);
    }
    for (const row of areaGroups) {
      monitorsByUser.set(row.userId, (monitorsByUser.get(row.userId) ?? 0) + row._count._all);
    }

    for (const row of events) {
      if (!row.userId) continue;
      if (!lastEventByUser.has(row.userId)) {
        lastEventByUser.set(row.userId, row.createdAt);
        continue;
      }
      if (
        !previousEventByUser.has(row.userId) &&
        row.createdAt.getTime() <= quietBefore.getTime()
      ) {
        previousEventByUser.set(row.userId, row.createdAt);
      }
    }

    for (const visitor of visitors) {
      if (!visitor.userId) continue;
      const at = visitor.sessions[0]?.lastSeenAt;
      if (!at) continue;
      const prev = lastSessionByUser.get(visitor.userId);
      if (!prev || at > prev) lastSessionByUser.set(visitor.userId, at);
    }

    for (const cid of customerIds) {
      const view24 = views24hByUser.get(cid);
      const view7 = views7dByUser.get(cid);
      const sessionAt = lastSessionByUser.get(cid) ?? null;
      const eventAt = lastEventByUser.get(cid) ?? null;
      const lastSeenAt = laterDate(sessionAt, eventAt);

      resultMap.set(cid, {
        views24h: view24?.count ?? 0,
        distinctListings24h: view24?.mls.size ?? 0,
        views7d: view7?.count ?? 0,
        distinctListings7d: view7?.mls.size ?? 0,
        saves: savesByUser.get(cid) ?? 0,
        searches: searchesByUser.get(cid) ?? 0,
        monitors: monitorsByUser.get(cid) ?? 0,
        lastSeenAt,
        lastMeaningfulAt: lastSeenAt,
        previousMeaningfulAt: previousEventByUser.get(cid) ?? null,
      });
    }

    return resultMap;
  },
);

const loadRequestScopedCustomerWorkspaces = cache(
  async function loadRequestScopedCustomerWorkspaces(
    normalizedCustomerIdsKey: string,
  ): Promise<Map<string, string | null>> {
    const map = new Map<string, string | null>();
    if (!normalizedCustomerIdsKey) return map;
    const customerIds = normalizedCustomerIdsKey.split(",").filter(Boolean);
    if (customerIds.length === 0) return map;
    const users = await prisma.user.findMany({
      where: { id: { in: customerIds } },
      select: { id: true, workspaceId: true },
    });
    for (const user of users) {
      map.set(user.id, user.workspaceId);
    }
    return map;
  },
);

const loadRequestScopedLeadWorkspaces = cache(
  async function loadRequestScopedLeadWorkspaces(
    normalizedLeadIdsKey: string,
  ): Promise<
    Map<
      string,
      {
        workspaceId: string | null;
        source: string;
        inquiryTag: string | null;
        intent: string;
        isBuyer: boolean | null;
        isSeller: boolean | null;
      }
    >
  > {
    const map = new Map<
      string,
      {
        workspaceId: string | null;
        source: string;
        inquiryTag: string | null;
        intent: string;
        isBuyer: boolean | null;
        isSeller: boolean | null;
      }
    >();
    if (!normalizedLeadIdsKey) return map;
    const leadIds = normalizedLeadIdsKey.split(",").filter(Boolean);
    if (leadIds.length === 0) return map;
    const leads = await prisma.lead.findMany({
      where: { id: { in: leadIds } },
      select: {
        id: true,
        workspaceId: true,
        source: true,
        inquiryTag: true,
        intent: true,
        isBuyer: true,
        isSeller: true,
      },
    });
    for (const lead of leads) {
      map.set(lead.id, {
        workspaceId: lead.workspaceId,
        source: lead.source,
        inquiryTag: lead.inquiryTag,
        intent: lead.intent,
        isBuyer: lead.isBuyer,
        isSeller: lead.isSeller,
      });
    }
    return map;
  },
);

function workspaceMatches(
  rowWorkspaceId: string | null | undefined,
  leadWorkspaceId: string | null | undefined,
): boolean {
  const row = rowWorkspaceId?.trim() || null;
  const lead = leadWorkspaceId?.trim() || null;
  if (!lead) return false;
  if (!row) return true;
  return row === lead;
}

const loadRequestScopedLeadCrmSignals = cache(
  async function loadRequestScopedLeadCrmSignals(
    normalizedLeadIdsKey: string,
  ): Promise<Map<string, CrmLeadSignals>> {
    const map = new Map<string, CrmLeadSignals>();
    if (!normalizedLeadIdsKey) return map;
    const leadIds = normalizedLeadIdsKey.split(",").filter(Boolean);
    if (leadIds.length === 0) return map;

    const since = new Date(Date.now() - CRM_SIGNAL_WINDOW_MS);
    const now = new Date();
    const leadMeta = await loadRequestScopedLeadWorkspaces(normalizedLeadIdsKey);

    const [emails, messages, appointments, tours, tasks, inquiryLeads] =
      await Promise.all([
        prisma.leadEmailLog.findMany({
          where: { leadId: { in: leadIds }, createdAt: { gte: since } },
          select: {
            leadId: true,
            workspaceId: true,
            createdAt: true,
            openedAt: true,
            clickedAt: true,
          },
          take: Math.min(Math.max(leadIds.length * 6, 40), 2000),
        }),
        prisma.message.findMany({
          where: {
            leadId: { in: leadIds },
            deletedAt: null,
            createdAt: { gte: since },
            senderKind: { in: ["CUSTOMER", "AGENT"] },
          },
          select: {
            leadId: true,
            workspaceId: true,
            senderKind: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: Math.min(Math.max(leadIds.length * 8, 40), 2500),
        }),
        prisma.appointment.findMany({
          where: {
            leadId: { in: leadIds },
            status: { in: ["REQUESTED", "CONFIRMED", "RESCHEDULED"] },
          },
          select: { leadId: true, type: true, status: true, createdAt: true },
          take: Math.min(Math.max(leadIds.length * 3, 20), 800),
        }),
        prisma.viewingTour.findMany({
          where: {
            leadId: { in: leadIds },
            status: "REQUESTED",
          },
          select: { leadId: true, workspaceId: true, requestedAt: true, createdAt: true },
          take: Math.min(Math.max(leadIds.length * 2, 20), 400),
        }),
        prisma.agentTask.findMany({
          where: {
            leadId: { in: leadIds },
            status: "OPEN",
            dueAt: { lt: now },
          },
          select: { leadId: true, workspaceId: true },
          take: Math.min(Math.max(leadIds.length * 2, 20), 400),
        }),
        prisma.lead.findMany({
          where: {
            id: { in: leadIds },
            source: { in: [...CUSTOMER_INQUIRY_SOURCES] },
          },
          select: { id: true, source: true, inquiryTag: true, createdAt: true },
        }),
      ]);

    for (const leadId of leadIds) {
      map.set(leadId, { ...EMPTY_CRM_SIGNALS });
    }

    for (const lead of inquiryLeads) {
      const bucket = map.get(lead.id);
      if (!bucket) continue;
      bucket.inquiryCount += 1;
      if (lead.source === "HOME_VALUATION" || lead.inquiryTag === "HOME_VALUE") {
        bucket.sellerValuation = true;
      }
      bucket.lastCrmAt = laterDate(bucket.lastCrmAt, lead.createdAt);
    }

    for (const email of emails) {
      const bucket = map.get(email.leadId);
      if (!bucket) continue;
      if (
        !workspaceMatches(
          email.workspaceId,
          leadMeta.get(email.leadId)?.workspaceId,
        )
      ) {
        continue;
      }
      if (email.clickedAt) bucket.emailClicks += 1;
      if (
        email.openedAt &&
        !isScannerEmailOpen({ sentAt: email.createdAt, openedAt: email.openedAt })
      ) {
        bucket.emailOpens += 1;
      }
      bucket.lastCrmAt = laterDate(
        bucket.lastCrmAt,
        email.clickedAt ?? email.openedAt ?? email.createdAt,
      );
    }

    const lastCustomerByLead = new Map<string, Date>();
    const lastAgentByLead = new Map<string, Date>();
    for (const message of messages) {
      const bucket = map.get(message.leadId);
      if (!bucket) continue;
      if (
        !workspaceMatches(
          message.workspaceId,
          leadMeta.get(message.leadId)?.workspaceId,
        )
      ) {
        continue;
      }
      if (message.senderKind === "CUSTOMER") {
        bucket.inboundCount += 1;
        if (!lastCustomerByLead.has(message.leadId)) {
          lastCustomerByLead.set(message.leadId, message.createdAt);
          bucket.lastInboundAt = message.createdAt;
        }
      } else if (message.senderKind === "AGENT") {
        if (!lastAgentByLead.has(message.leadId)) {
          lastAgentByLead.set(message.leadId, message.createdAt);
        }
      }
      bucket.lastCrmAt = laterDate(bucket.lastCrmAt, message.createdAt);
    }
    for (const [leadId, inboundAt] of lastCustomerByLead) {
      const bucket = map.get(leadId);
      if (!bucket) continue;
      const agentAt = lastAgentByLead.get(leadId);
      bucket.unansweredInbound = !agentAt || agentAt < inboundAt;
    }

    for (const appointment of appointments) {
      if (!appointment.leadId) continue;
      const bucket = map.get(appointment.leadId);
      if (!bucket) continue;
      if (
        appointment.type === "SHOWING" ||
        appointment.type === "VIRTUAL_VIEWING"
      ) {
        bucket.appointmentRequest = true;
        bucket.viewingRequest = true;
      }
      if (appointment.type === "VALUATION_CALL") {
        bucket.sellerValuation = true;
        bucket.appointmentRequest = true;
      }
      bucket.lastCrmAt = laterDate(bucket.lastCrmAt, appointment.createdAt);
    }

    for (const tour of tours) {
      if (!tour.leadId) continue;
      const bucket = map.get(tour.leadId);
      if (!bucket) continue;
      if (
        !workspaceMatches(
          tour.workspaceId,
          leadMeta.get(tour.leadId)?.workspaceId,
        )
      ) {
        continue;
      }
      bucket.viewingRequest = true;
      bucket.lastCrmAt = laterDate(
        bucket.lastCrmAt,
        tour.requestedAt ?? tour.createdAt,
      );
    }

    for (const task of tasks) {
      if (!task.leadId) continue;
      const bucket = map.get(task.leadId);
      if (!bucket) continue;
      if (
        !workspaceMatches(
          task.workspaceId,
          leadMeta.get(task.leadId)?.workspaceId,
        )
      ) {
        continue;
      }
      bucket.overdueTask = true;
    }

    return map;
  },
);

function toHotLeadInput(
  lead: HotnessMapLead,
  hydrated?: {
    workspaceId: string | null;
    source: string;
    inquiryTag: string | null;
    intent: string;
    isBuyer: boolean | null;
    isSeller: boolean | null;
  },
): HotLeadInput {
  return {
    leadId: lead.id,
    customerId: lead.customerId,
    status: lead.status,
    score: lead.score,
    createdAt: lead.createdAt,
    firstRespondedAt: lead.firstRespondedAt,
    workspaceId: lead.workspaceId ?? hydrated?.workspaceId ?? null,
    source: lead.source ?? hydrated?.source ?? null,
    inquiryTag: lead.inquiryTag ?? hydrated?.inquiryTag ?? null,
    intent: lead.intent ?? hydrated?.intent ?? null,
    isBuyer: lead.isBuyer ?? hydrated?.isBuyer ?? null,
    isSeller: lead.isSeller ?? hydrated?.isSeller ?? null,
  };
}

/**
 * Batch hotness for Launchpad / leads table — a few queries instead of 3×N.
 *
 * Listing views use groupBy (userId, mlsNumber) inside the 24h window instead of
 * an unbounded findMany of every raw view row (production: thousands of re-views
 * collapse to tens of groups).
 */
export async function computeHotnessMap(
  leads: HotnessMapLead[],
): Promise<Map<string, HotnessSnapshot>> {
  const map = new Map<string, HotnessSnapshot>();
  if (leads.length === 0) return map;

  const rawCustomerIds = leads
    .map((l) => l.customerId)
    .filter((id): id is string => Boolean(id));

  const sortedUniqueCustomerIds = Array.from(new Set(rawCustomerIds)).sort();
  const cacheKey = sortedUniqueCustomerIds.join(",");
  const sortedLeadIds = Array.from(new Set(leads.map((lead) => lead.id))).sort();
  const leadCacheKey = sortedLeadIds.join(",");

  const [signalsMap, customerWorkspaces, leadMeta, crmMap] = await Promise.all([
    loadRequestScopedCustomerSignals(cacheKey),
    loadRequestScopedCustomerWorkspaces(cacheKey),
    loadRequestScopedLeadWorkspaces(leadCacheKey),
    loadRequestScopedLeadCrmSignals(leadCacheKey),
  ]);

  for (const lead of leads) {
    const hydrated = leadMeta.get(lead.id);
    const input = toHotLeadInput(lead, hydrated);
    const cid = lead.customerId;
    const customerWorkspaceId = cid ? customerWorkspaces.get(cid) : null;
    const allowCustomerSignals = Boolean(
      cid &&
        canUseCustomerScopedSignals({
          leadWorkspaceId: input.workspaceId,
          customerWorkspaceId,
        }),
    );
    const customerSignals = allowCustomerSignals && cid
      ? signalsMap.get(cid) ?? EMPTY_CUSTOMER_SIGNALS
      : EMPTY_CUSTOMER_SIGNALS;
    const crm = crmMap.get(lead.id) ?? EMPTY_CRM_SIGNALS;
    const signals = {
      ...customerSignals,
      lastMeaningfulAt: laterDate(customerSignals.lastMeaningfulAt, crm.lastCrmAt),
    };

    map.set(lead.id, scoreHotness(input, signals, crm));
  }

  return map;
}

export function serializeHotness(hot: HotnessSnapshot) {
  return {
    hotness: hot.hotness,
    views24h: hot.views24h,
    distinctListings24h: hot.distinctListings24h,
    isOnline: hot.isOnline,
    binge: hot.binge,
    lastSeenAt: hot.lastSeenAt?.toISOString() ?? null,
    slaHoursOpen: hot.slaHoursOpen,
    classification: hot.classification,
    reactivated: hot.reactivated,
    followUpUrgency: hot.followUpUrgency,
    reasons: hot.reasons,
    recommendedActions: hot.recommendedActions,
    recentEngagement: hot.recentEngagement,
    side: hot.side,
  };
}
