/**
 * Lead Intelligence scoring — pure functions over first-party CRM signals.
 * Extends the existing hotness engine. No Prisma, no demographic inputs.
 */

import { CUSTOMER_INQUIRY_SOURCES } from "@/lib/agent/inquiry-sources";

export const INTELLIGENCE_HOT_MIN = 60;
export const INTELLIGENCE_WARM_MIN = 25;
export const EMAIL_OPEN_SCANNER_MS = 15_000;
export const REACTIVATION_QUIET_MS = 14 * 24 * 60 * 60 * 1000;
export const REACTIVATION_RECENT_MS = 7 * 24 * 60 * 60 * 1000;

export type LeadIntelligenceClass = "HOT" | "WARM" | "COLD" | "INSUFFICIENT";

export type LeadIntelligenceSide = "BUYER" | "SELLER" | "BOTH";

export type LeadIntelligenceReason = {
  key: string;
  label: string;
  points: number;
};

export type LeadIntelligenceResult = {
  engagement: number;
  classification: LeadIntelligenceClass;
  reactivated: boolean;
  followUpUrgency: number;
  reasons: LeadIntelligenceReason[];
  recommendedActions: string[];
  recentEngagement: string[];
  side: LeadIntelligenceSide;
};

export type LeadIntelligenceLeadInput = {
  status: string;
  score: number;
  createdAt: Date;
  firstRespondedAt: Date | null;
  source?: string | null;
  inquiryTag?: string | null;
  intent?: string | null;
  isBuyer?: boolean | null;
  isSeller?: boolean | null;
  hasConsumerAccount: boolean;
};

export type LeadIntelligenceSignals = {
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
};

export const EMPTY_INTELLIGENCE_SIGNALS: LeadIntelligenceSignals = {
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
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function canUseCustomerScopedSignals(input: {
  leadWorkspaceId: string | null | undefined;
  customerWorkspaceId: string | null | undefined;
}): boolean {
  const leadWorkspaceId = input.leadWorkspaceId?.trim() || null;
  const customerWorkspaceId = input.customerWorkspaceId?.trim() || null;
  if (!leadWorkspaceId || !customerWorkspaceId) return false;
  return leadWorkspaceId === customerWorkspaceId;
}

export function isScannerEmailOpen(input: {
  sentAt: Date;
  openedAt: Date | null;
}): boolean {
  if (!input.openedAt) return false;
  return input.openedAt.getTime() - input.sentAt.getTime() < EMAIL_OPEN_SCANNER_MS;
}

export function decayFactor(at: Date | null, now: Date, halfLifeDays: number): number {
  if (!at) return 0;
  const ageDays = Math.max(0, (now.getTime() - at.getTime()) / DAY_MS);
  return Math.exp(-ageDays / halfLifeDays);
}

export function resolveIntelligenceSide(input: {
  intent?: string | null;
  isBuyer?: boolean | null;
  isSeller?: boolean | null;
}): LeadIntelligenceSide {
  const buyer = input.isBuyer === true || input.intent === "BUYER";
  const seller = input.isSeller === true || input.intent === "SELLER";
  if (buyer && seller) return "BOTH";
  if (seller) return "SELLER";
  return "BUYER";
}

function cap(value: number, max: number): number {
  return Math.max(0, Math.min(max, value));
}

function addReason(
  reasons: LeadIntelligenceReason[],
  key: string,
  label: string,
  points: number,
) {
  const rounded = Math.round(points);
  if (rounded <= 0) return;
  reasons.push({ key, label, points: rounded });
}

function isInquirySource(source: string | null | undefined): boolean {
  if (!source) return false;
  return (CUSTOMER_INQUIRY_SOURCES as readonly string[]).includes(source);
}

function isViewingSource(source: string | null | undefined, inquiryTag: string | null | undefined): boolean {
  return (
    source === "SHOWING_REQUEST" ||
    source === "VIRTUAL_VIEWING" ||
    inquiryTag === "VIEWING"
  );
}

function isValuationSource(source: string | null | undefined, inquiryTag: string | null | undefined): boolean {
  return source === "HOME_VALUATION" || inquiryTag === "HOME_VALUE";
}

export function scoreLeadIntelligence(
  lead: LeadIntelligenceLeadInput,
  signals: LeadIntelligenceSignals,
  now: Date = new Date(),
): LeadIntelligenceResult {
  const side = resolveIntelligenceSide(lead);
  const reasons: LeadIntelligenceReason[] = [];
  const recentEngagement: string[] = [];
  let engagement = 0;

  const inquiryPoints = lead.hasConsumerAccount
    ? cap(signals.inquiryCount, 2) * 22
    : isInquirySource(lead.source)
      ? 24
      : 0;
  if (inquiryPoints > 0) {
    addReason(reasons, "inquiry", "Explicit inquiry on file", inquiryPoints);
    recentEngagement.push("Submitted an inquiry");
    engagement += inquiryPoints;
  }

  if (signals.unansweredInbound || signals.inboundCount > 0) {
    const inboundDecay = decayFactor(signals.lastInboundAt, now, 10);
    const inboundPoints = cap(22 * Math.max(inboundDecay, signals.unansweredInbound ? 0.7 : 0), 22);
    addReason(
      reasons,
      "inbound",
      signals.unansweredInbound ? "Unanswered inbound reply" : "Recent inbound reply",
      inboundPoints,
    );
    recentEngagement.push(
      signals.unansweredInbound ? "Waiting on a reply" : "Replied recently",
    );
    engagement += inboundPoints;
  }

  const viewing =
    signals.viewingRequest ||
    signals.appointmentRequest ||
    isViewingSource(lead.source, lead.inquiryTag);
  if (viewing && (side === "BUYER" || side === "BOTH")) {
    addReason(reasons, "viewing", "Viewing or showing request", 20);
    recentEngagement.push("Requested a viewing");
    engagement += 20;
  }

  const valuation =
    signals.sellerValuation || isValuationSource(lead.source, lead.inquiryTag);
  if (valuation && (side === "SELLER" || side === "BOTH")) {
    addReason(reasons, "valuation", "Home valuation request", 20);
    recentEngagement.push("Requested a home valuation");
    engagement += 20;
  }

  const passiveAt = signals.lastMeaningfulAt ?? signals.lastSeenAt;
  const passiveDecay = passiveAt
    ? Math.max(0.35, decayFactor(passiveAt, now, 7))
    : signals.views7d > 0 || signals.saves > 0 || signals.searches > 0 || signals.monitors > 0
      ? 0.55
      : 0;

  if (side === "BUYER" || side === "BOTH") {
    const distinctViews = cap(signals.distinctListings7d, 5);
    const viewPoints = distinctViews * 3 * passiveDecay;
    addReason(reasons, "views", `${signals.distinctListings7d} listings viewed this week`, viewPoints);
    if (signals.distinctListings7d > 0) {
      recentEngagement.push(`Viewed ${signals.distinctListings7d} listing${signals.distinctListings7d === 1 ? "" : "s"}`);
    }
    engagement += viewPoints;

    const repeatViews = cap(Math.max(0, signals.views7d - signals.distinctListings7d), 6) * passiveDecay;
    addReason(reasons, "repeat-views", "Repeat listing views", repeatViews);
    engagement += repeatViews;

    const savePoints = cap(signals.saves, 3) * 4 * passiveDecay;
    addReason(reasons, "saves", "Saved listings", savePoints);
    if (signals.saves > 0) recentEngagement.push("Saved listings");
    engagement += savePoints;

    const searchPoints = cap(signals.searches, 2) * 5 * passiveDecay;
    addReason(reasons, "searches", "Saved searches", searchPoints);
    if (signals.searches > 0) recentEngagement.push("Saved a search");
    engagement += searchPoints;
  }

  if (side === "SELLER" || side === "BOTH") {
    const monitorPoints = cap(signals.monitors, 2) * 5 * passiveDecay;
    addReason(reasons, "monitors", "Property or area watches", monitorPoints);
    if (signals.monitors > 0) recentEngagement.push("Watching a property or area");
    engagement += monitorPoints;
  } else {
    const monitorPoints = cap(signals.monitors, 2) * 3 * passiveDecay;
    addReason(reasons, "monitors", "Property or area watches", monitorPoints);
    engagement += monitorPoints;
  }

  const clickPoints = cap(signals.emailClicks, 2) * 6;
  addReason(reasons, "email-clicks", "Clicked a CRM email", clickPoints);
  if (signals.emailClicks > 0) recentEngagement.push("Clicked an email");
  engagement += clickPoints;

  const openPoints = cap(signals.emailOpens, 3);
  addReason(reasons, "email-opens", "Opened a CRM email", openPoints);
  engagement += openPoints;

  const online =
    Boolean(signals.lastSeenAt) &&
    now.getTime() - (signals.lastSeenAt?.getTime() ?? 0) < 3 * 60 * 1000;
  if (online) {
    addReason(reasons, "online", "Active on the site now", 4);
    recentEngagement.push("Online now");
    engagement += 4;
  }

  if (signals.distinctListings24h >= 3) {
    addReason(reasons, "binge", "Browsed several listings today", 4);
    engagement += 4;
  }

  const stored = cap(Math.round(lead.score / 8), 12);
  addReason(reasons, "crm-score", "Existing CRM score", stored);
  engagement += stored;

  engagement = cap(Math.round(engagement), 100);

  const lastMeaningful = signals.lastMeaningfulAt ?? signals.lastSeenAt ?? signals.lastInboundAt;
  const previousMeaningful = signals.previousMeaningfulAt;
  const reactivated = Boolean(
    lastMeaningful &&
      previousMeaningful &&
      now.getTime() - lastMeaningful.getTime() <= REACTIVATION_RECENT_MS &&
      lastMeaningful.getTime() - previousMeaningful.getTime() >= REACTIVATION_QUIET_MS,
  );
  if (reactivated) {
    reasons.push({
      key: "reactivated",
      label: "Returned after a quiet period",
      points: 0,
    });
    recentEngagement.push("Reactivated after going quiet");
  }

  const hasCrmActivity =
    inquiryPoints > 0 ||
    signals.inboundCount > 0 ||
    viewing ||
    valuation ||
    signals.emailClicks > 0 ||
    signals.emailOpens > 0;
  const hasConsumerActivity =
    signals.views7d > 0 ||
    signals.saves > 0 ||
    signals.searches > 0 ||
    signals.monitors > 0 ||
    Boolean(signals.lastSeenAt);
  const insufficient =
    engagement < 12 &&
    !hasCrmActivity &&
    (!lead.hasConsumerAccount || !hasConsumerActivity);

  let classification: LeadIntelligenceClass;
  if (insufficient) classification = "INSUFFICIENT";
  else if (engagement >= INTELLIGENCE_HOT_MIN) classification = "HOT";
  else if (engagement >= INTELLIGENCE_WARM_MIN) classification = "WARM";
  else classification = "COLD";

  let followUpUrgency = 0;
  if (signals.unansweredInbound) followUpUrgency += 40;
  if (lead.status === "NEW_LEAD" && !lead.firstRespondedAt) {
    const slaHours = (now.getTime() - lead.createdAt.getTime()) / (60 * 60 * 1000);
    followUpUrgency += 25 + cap(slaHours, 20);
  }
  if (viewing || valuation) followUpUrgency += 20;
  if (signals.overdueTask) followUpUrgency += 15;
  if (
    (classification === "HOT" || reactivated) &&
    (!lead.firstRespondedAt ||
      now.getTime() - (lead.firstRespondedAt?.getTime() ?? 0) > 2 * DAY_MS)
  ) {
    followUpUrgency += 12;
  }
  followUpUrgency = cap(Math.round(followUpUrgency), 100);

  const recommendedActions: string[] = [];
  if (signals.unansweredInbound) recommendedActions.push("Reply to the latest inbound message");
  if (lead.status === "NEW_LEAD" && !lead.firstRespondedAt) {
    recommendedActions.push("Make first contact on this new lead");
  }
  if (viewing) recommendedActions.push("Confirm the viewing request");
  if (valuation) recommendedActions.push("Follow up on the valuation request");
  if (reactivated) recommendedActions.push("Reach out while interest is back");
  if (classification === "HOT" && recommendedActions.length === 0) {
    recommendedActions.push("Follow up on current high engagement");
  }
  if (classification === "WARM" && recommendedActions.length === 0) {
    recommendedActions.push("Send a relevant follow-up");
  }
  if (classification === "INSUFFICIENT") {
    recommendedActions.push("Wait for more activity or make a first introduction");
  }
  if (classification === "COLD" && recommendedActions.length === 0) {
    recommendedActions.push("Keep on a light nurture cadence");
  }

  reasons.sort((a, b) => b.points - a.points);

  return {
    engagement,
    classification,
    reactivated,
    followUpUrgency,
    reasons: reasons.slice(0, 6),
    recommendedActions: recommendedActions.slice(0, 3),
    recentEngagement: [...new Set(recentEngagement)].slice(0, 5),
    side,
  };
}

export function classificationLabel(classification: LeadIntelligenceClass): string {
  switch (classification) {
    case "HOT":
      return "Hot";
    case "WARM":
      return "Warm";
    case "COLD":
      return "Cold";
    case "INSUFFICIENT":
      return "Insufficient activity";
    default: {
      const unreachable: never = classification;
      return unreachable;
    }
  }
}
