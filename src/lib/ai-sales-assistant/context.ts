import type { AgentOrgContext } from "@/lib/agent";
import { computeHotness } from "@/lib/agent/hotness";
import { canUseCustomerScopedSignals } from "@/lib/agent/lead-intelligence";
import { loadLeadPropertyMatching } from "@/lib/agent/load-lead-property-matching";
import { v2CanAccessLead } from "@/lib/agent/lead-profile-v2/access";
import type { MergedMatchPreferences } from "@/lib/agent/property-matching";
import { sanitizeUntrustedText } from "@/lib/ai-sales-assistant/sanitize";
import type { GroundedLeadFacts } from "@/lib/ai-sales-assistant/types";
import { prisma } from "@/lib/prisma";
import {
  formatSellerTimeframeState,
  readSellerTimeframeState,
} from "@/lib/property-address/seller-timeframe";
import { userIsTechnicalStaff } from "@/lib/technical-support/credentials";

const NOTE_TAKE = 6;
const MESSAGE_TAKE = 8;
const EMAIL_TAKE = 6;
const TASK_TAKE = 5;

export async function loadGroundedLeadFacts(
  ctx: AgentOrgContext,
  leadId: string,
): Promise<GroundedLeadFacts | null> {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      organizationId: true,
      workspaceId: true,
      assignedAgentId: true,
      customerId: true,
      status: true,
      score: true,
      createdAt: true,
      firstRespondedAt: true,
      source: true,
      inquiryTag: true,
      intent: true,
      isBuyer: true,
      isSeller: true,
      notes: true,
      listingMls: true,
      prospectName: true,
      captureContext: true,
      customer: {
        select: {
          id: true,
          name: true,
          workspaceId: true,
          purchaseTimeframe: true,
          mortgageFinancing: true,
          isSeller: true,
        },
      },
    },
  });
  if (!lead || !v2CanAccessLead(ctx, lead)) return null;
  if (!ctx.workspaceId || lead.workspaceId !== ctx.workspaceId) return null;

  const [agentIsStaff, customerIsStaff, matching] = await Promise.all([
    userIsTechnicalStaff(ctx.user.id),
    lead.customerId ? userIsTechnicalStaff(lead.customerId) : Promise.resolve(false),
    loadLeadPropertyMatching(ctx, leadId),
  ]);
  if (!matching) return null;

  const displayName =
    sanitizeUntrustedText(lead.customer?.name ?? lead.prospectName, 80) ||
    "This customer";
  const agentName =
    sanitizeUntrustedText(ctx.user.name, 80) ||
    sanitizeUntrustedText(ctx.user.email, 80) ||
    "your agent";
  const workspaceName =
    sanitizeUntrustedText(ctx.workspaceName, 80) || "the brokerage";

  if (agentIsStaff || customerIsStaff || matching.excluded) {
    return emptyFacts({
      leadId: lead.id,
      workspaceId: lead.workspaceId ?? ctx.workspaceId,
      displayName,
      agentName,
      agentEmail: ctx.user.email,
      workspaceName,
      status: lead.status,
      excluded: true,
    });
  }

  const allowSignals = Boolean(
    lead.customerId &&
      canUseCustomerScopedSignals({
        leadWorkspaceId: lead.workspaceId,
        customerWorkspaceId: lead.customer?.workspaceId,
      }),
  );

  const [hot, notes, messages, emails, tasks] = await Promise.all([
    computeHotness({
      leadId: lead.id,
      customerId: lead.customerId,
      status: lead.status,
      score: lead.score,
      createdAt: lead.createdAt,
      firstRespondedAt: lead.firstRespondedAt,
      workspaceId: lead.workspaceId,
      source: lead.source,
      inquiryTag: lead.inquiryTag,
      intent: lead.intent,
      isBuyer: lead.isBuyer,
      isSeller: lead.isSeller,
    }),
    prisma.leadNote.findMany({
      where: { leadId: lead.id, workspaceId: lead.workspaceId },
      orderBy: { createdAt: "desc" },
      take: NOTE_TAKE,
      select: { body: true, createdAt: true },
    }),
    lead.workspaceId
      ? prisma.message.findMany({
          where: {
            leadId: lead.id,
            workspaceId: lead.workspaceId,
            deletedAt: null,
          },
          orderBy: { createdAt: "desc" },
          take: MESSAGE_TAKE,
          select: {
            body: true,
            channel: true,
            senderKind: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
    prisma.leadEmailLog.findMany({
      where: { leadId: lead.id },
      orderBy: { createdAt: "desc" },
      take: EMAIL_TAKE,
      select: { subject: true, createdAt: true, openedAt: true },
    }),
    prisma.agentTask.findMany({
      where: { leadId: lead.id },
      orderBy: { createdAt: "desc" },
      take: TASK_TAKE,
      select: { title: true, status: true, dueAt: true },
    }),
  ]);

  const confirmedPreferences = preferenceBits(matching.preferences, "confirmed");
  const inferredInterests = preferenceBits(matching.preferences, "inferred");
  const sellerTimeframe = formatSellerTimeframeState(
    readSellerTimeframeState(lead.captureContext),
  );
  if (sellerTimeframe) {
    confirmedPreferences.push(`Selling timeframe: ${sellerTimeframe}`);
  }
  if (lead.customer?.purchaseTimeframe) {
    confirmedPreferences.push(
      `Purchase timeframe: ${String(lead.customer.purchaseTimeframe).replaceAll("_", " ").toLowerCase()}`,
    );
  }
  if (lead.customer?.mortgageFinancing) {
    confirmedPreferences.push(
      `Financing: ${String(lead.customer.mortgageFinancing).replaceAll("_", " ").toLowerCase()}`,
    );
  }

  const recentActivity = [
    ...hot.recentEngagement,
    ...matching.engagementHistory.slice(0, 3).map((row) => {
      const bits = [
        row.label,
        row.views ? `${row.views} view${row.views === 1 ? "" : "s"}` : null,
        row.saved ? "saved" : null,
      ].filter(Boolean);
      return bits.join(" · ");
    }),
  ].slice(0, 6);

  const propertyInterests = [
    ...matching.matches.slice(0, 3).map((row) => row.addressLine),
    ...matching.engagementHistory.slice(0, 3).map((row) => row.label),
  ].filter((value, index, all) => all.indexOf(value) === index);

  const sanitizedNotes = notes
    .map((note) => sanitizeUntrustedText(note.body, 220))
    .filter(Boolean);
  if (lead.notes) {
    const leadNote = sanitizeUntrustedText(lead.notes, 220);
    if (leadNote) sanitizedNotes.unshift(leadNote);
  }

  const sanitizedMessages = messages
    .map((message) => {
      const body = sanitizeUntrustedText(message.body, 180);
      if (!body) return "";
      return `${message.senderKind.toLowerCase()} ${message.channel.toLowerCase()}: ${body}`;
    })
    .filter(Boolean);

  const lastCustomerMessage = messages.find(
    (message) => message.senderKind === "CUSTOMER" && message.body,
  );
  const lastAgentMessage = messages.find(
    (message) =>
      (message.senderKind === "AGENT" || message.senderKind === "ADMIN") &&
      message.body,
  );
  const unansweredQuestions =
    lastCustomerMessage &&
    (!lastAgentMessage || lastCustomerMessage.createdAt > lastAgentMessage.createdAt)
      ? [sanitizeUntrustedText(lastCustomerMessage.body, 180)].filter(Boolean)
      : [];

  const lastInteraction =
    sanitizedMessages[0] ??
    (emails[0]
      ? `Email: ${sanitizeUntrustedText(emails[0].subject, 80) || "untitled"}`
      : recentActivity[0] ?? null);

  const missingInformation = missingBits({
    confirmedPreferences,
    inferredInterests,
    hasPhoneOrEmail: Boolean(lead.customerId || lead.prospectName),
    purchaseTimeframe: Boolean(lead.customer?.purchaseTimeframe),
    seller: Boolean(lead.isSeller || lead.customer?.isSeller),
    sellerTimeframe: Boolean(sellerTimeframe),
  });

  const communicationSummary = [
    messages.length
      ? `${messages.length} recent conversation message${messages.length === 1 ? "" : "s"}`
      : "No recent conversation messages",
    emails.length
      ? `${emails.length} recent email${emails.length === 1 ? "" : "s"}`
      : "No recent emails",
    tasks.length
      ? `${tasks.filter((task) => task.status !== "DONE").length} open task${tasks.length === 1 ? "" : "s"}`
      : "No recent tasks",
  ].join(" · ");

  const opportunities = [
    ...matching.matches.slice(0, 2).map(
      (row) => `${row.addressLine} scored ${row.score}/100`,
    ),
    matching.intent.classification !== "INSUFFICIENT"
      ? `Purchase intent ${matching.intent.classification}`
      : null,
  ].filter((value): value is string => Boolean(value));

  const recommendedAction =
    matching.recommendedAction ||
    hot.recommendedActions[0] ||
    matching.intent.recommendedAction;
  const evidence = [
    ...hot.reasons.slice(0, 3).map((reason) => reason.label),
    ...matching.intent.reasons.slice(0, 3).map((reason) => reason.label),
    confirmedPreferences[0] ? `Confirmed: ${confirmedPreferences[0]}` : null,
    inferredInterests[0] ? `Inferred: ${inferredInterests[0]}` : null,
  ].filter((value): value is string => Boolean(value));

  const insufficient =
    matching.insufficientPreferences &&
    confirmedPreferences.length === 0 &&
    recentActivity.length === 0;

  return {
    leadId: lead.id,
    workspaceId: lead.workspaceId ?? ctx.workspaceId,
    displayName,
    side: hot.side,
    status: lead.status,
    agentName,
    agentEmail: ctx.user.email,
    workspaceName,
    confirmedPreferences,
    inferredInterests,
    missingInformation,
    recentActivity,
    communicationSummary,
    lastInteraction,
    unansweredQuestions,
    propertyInterests,
    opportunities,
    engagementLabel: `${hot.classification} · score ${hot.hotness} · urgency ${hot.followUpUrgency}`,
    purchaseReadiness:
      matching.intent.score == null
        ? "Purchase readiness is insufficient from the data on file."
        : `${matching.intent.classification} · ${matching.intent.score}/100`,
    recommendedAction,
    why: insufficient
      ? "There is not enough confirmed or observed information to recommend a more specific action."
      : evidence[0]
        ? `Recommended because ${evidence[0].toLowerCase()}.`
        : "Recommended from the current engagement and matching signals on file.",
    evidence,
    insufficient,
    notes: sanitizedNotes.slice(0, NOTE_TAKE),
    messages: sanitizedMessages,
  };
}

function preferenceBits(
  prefs: MergedMatchPreferences,
  origin: "confirmed" | "inferred",
): string[] {
  const bits: string[] = [];
  if (prefs.cities.origin === origin && prefs.cities.value.length > 0) {
    bits.push(prefs.cities.value.join(", "));
  }
  if (prefs.communities.origin === origin && prefs.communities.value.length > 0) {
    bits.push(prefs.communities.value.join(", "));
  }
  if (prefs.transactionType.origin === origin && prefs.transactionType.value) {
    bits.push(prefs.transactionType.value === "LEASE" ? "Rental" : "Purchase");
  }
  if (prefs.minPrice.origin === origin && prefs.minPrice.value != null) {
    bits.push(`Min $${prefs.minPrice.value.toLocaleString("en-CA")}`);
  }
  if (prefs.maxPrice.origin === origin && prefs.maxPrice.value != null) {
    bits.push(`Max $${prefs.maxPrice.value.toLocaleString("en-CA")}`);
  }
  if (prefs.propertyTypes.origin === origin && prefs.propertyTypes.value.length > 0) {
    bits.push(prefs.propertyTypes.value.join(", "));
  }
  if (prefs.minBeds.origin === origin && prefs.minBeds.value != null) {
    bits.push(`${prefs.minBeds.value}+ beds`);
  }
  return bits;
}

function missingBits(input: {
  confirmedPreferences: string[];
  inferredInterests: string[];
  hasPhoneOrEmail: boolean;
  purchaseTimeframe: boolean;
  seller: boolean;
  sellerTimeframe: boolean;
}): string[] {
  const missing: string[] = [];
  if (input.confirmedPreferences.length === 0) {
    missing.push("Confirmed buying preferences");
  }
  if (!input.purchaseTimeframe && !input.seller) {
    missing.push("Purchase timeframe");
  }
  if (input.seller && !input.sellerTimeframe) {
    missing.push("Selling timeframe");
  }
  if (!input.hasPhoneOrEmail) {
    missing.push("Linked customer contact");
  }
  if (
    input.confirmedPreferences.length === 0 &&
    input.inferredInterests.length === 0
  ) {
    missing.push("Observed listing interests");
  }
  return missing;
}

function emptyFacts(input: {
  leadId: string;
  workspaceId: string;
  displayName: string;
  agentName: string;
  agentEmail: string;
  workspaceName: string;
  status: string;
  excluded: boolean;
}): GroundedLeadFacts {
  return {
    leadId: input.leadId,
    workspaceId: input.workspaceId,
    displayName: input.displayName,
    side: "BUYER",
    status: input.status,
    agentName: input.agentName,
    agentEmail: input.agentEmail,
    workspaceName: input.workspaceName,
    confirmedPreferences: [],
    inferredInterests: [],
    missingInformation: input.excluded
      ? ["Technical Staff identities are excluded from AI generation."]
      : ["Customer information"],
    recentActivity: [],
    communicationSummary: "No customer communication is available.",
    lastInteraction: null,
    unansweredQuestions: [],
    propertyInterests: [],
    opportunities: [],
    engagementLabel: "Insufficient data",
    purchaseReadiness: "Insufficient data",
    recommendedAction: input.excluded
      ? "Do not generate customer AI content for Technical Staff."
      : "Collect confirmed preferences before recommending outreach.",
    why: "Required customer signals are unavailable.",
    evidence: [],
    insufficient: true,
    notes: [],
    messages: [],
  };
}
