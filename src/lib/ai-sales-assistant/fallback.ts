import { firstName, sanitizeUntrustedText } from "@/lib/ai-sales-assistant/sanitize";
import type {
  AiSalesChannel,
  AiSalesPurpose,
  AiSalesTone,
} from "@/lib/ai-sales-assistant/policy";
import type {
  AiCallPrepResult,
  AiMessageDraft,
  AiSummaryResult,
  GroundedLeadFacts,
} from "@/lib/ai-sales-assistant/types";

export function buildDeterministicSummary(
  facts: GroundedLeadFacts,
): AiSummaryResult {
  const name = facts.displayName || "This customer";
  const preferenceLine =
    facts.confirmedPreferences.length > 0
      ? `Confirmed preferences: ${facts.confirmedPreferences.join("; ")}.`
      : "No confirmed buying or selling preferences are on file.";
  const inferredLine =
    facts.inferredInterests.length > 0
      ? `Inferred interests, not confirmed: ${facts.inferredInterests.join("; ")}.`
      : "No inferred interests are available.";
  const activityLine =
    facts.recentActivity.length > 0
      ? `Recent activity: ${facts.recentActivity.join("; ")}.`
      : "No recent meaningful customer activity is on file.";
  return {
    customerSummary: [
      `${name} is a ${facts.side.toLowerCase()} lead in ${facts.status.replaceAll("_", " ").toLowerCase()}.`,
      preferenceLine,
      inferredLine,
      activityLine,
    ].join(" "),
    confirmedPreferences: facts.confirmedPreferences,
    inferredInterests: facts.inferredInterests,
    recentActivity: facts.recentActivity,
    engagement: facts.engagementLabel,
    purchaseReadiness: facts.purchaseReadiness,
    communicationSummary: facts.communicationSummary,
    missingInformation: facts.missingInformation,
    opportunities: facts.opportunities,
    recommendedAction: facts.recommendedAction,
    why: facts.why,
    evidence: facts.evidence,
    insufficient: facts.insufficient,
  };
}

export function buildDeterministicMessage(input: {
  facts: GroundedLeadFacts;
  channel: AiSalesChannel;
  purpose: AiSalesPurpose;
  tone: AiSalesTone;
}): AiMessageDraft {
  const greeting = greetingFor(input.tone, firstName(input.facts.displayName));
  const purposeLine = purposeCopy(input.facts, input.purpose);
  const close = closeFor(input.tone, input.facts.agentName, input.channel);
  const body = [greeting, purposeLine, close].filter(Boolean).join("\n\n");
  return {
    channel: input.channel,
    purpose: input.purpose,
    tone: input.tone,
    subject:
      input.channel === "email"
        ? emailSubject(input.facts, input.purpose)
        : null,
    body: sanitizeUntrustedText(body, input.channel === "sms" ? 320 : 1_200),
    evidence: input.facts.evidence.slice(0, 4),
    requiresApproval: true,
  };
}

export function buildDeterministicCallPrep(
  facts: GroundedLeadFacts,
): AiCallPrepResult {
  const summary = buildDeterministicSummary(facts);
  return {
    customerSummary: summary.customerSummary,
    lastInteraction: facts.lastInteraction ?? "No meaningful interaction is on file.",
    propertyInterests: facts.propertyInterests,
    unansweredQuestions: facts.unansweredQuestions,
    openingLine: `Hi ${firstName(facts.displayName)}, this is ${facts.agentName} from ${facts.workspaceName}. Do you have a couple of minutes?`,
    talkingPoints: [
      facts.confirmedPreferences[0]
        ? `Confirm ${facts.confirmedPreferences[0]}`
        : "Ask which cities, budget, and timing matter most",
      facts.propertyInterests[0]
        ? `Discuss interest in ${facts.propertyInterests[0]}`
        : "Ask which listings they want to review",
      facts.purchaseReadiness,
    ].filter(Boolean),
    questionsToClarify:
      facts.missingInformation.length > 0
        ? facts.missingInformation.slice(0, 4)
        : ["Has anything changed since the last conversation?"],
    objective: facts.recommendedAction,
    evidence: facts.evidence,
  };
}

export function groundedPrompt(facts: GroundedLeadFacts): string {
  return [
    `Lead: ${facts.displayName}`,
    `Side: ${facts.side}`,
    `Status: ${facts.status}`,
    `Confirmed preferences: ${facts.confirmedPreferences.join("; ") || "none on file"}`,
    `Inferred interests: ${facts.inferredInterests.join("; ") || "none on file"}`,
    `Recent activity: ${facts.recentActivity.join("; ") || "none on file"}`,
    `Engagement: ${facts.engagementLabel}`,
    `Purchase readiness: ${facts.purchaseReadiness}`,
    `Communication: ${facts.communicationSummary}`,
    `Missing: ${facts.missingInformation.join("; ") || "none"}`,
    `Opportunities: ${facts.opportunities.join("; ") || "none"}`,
    `Recommended action: ${facts.recommendedAction}`,
    `Why: ${facts.why}`,
    `Evidence: ${facts.evidence.join("; ") || "none"}`,
    `Notes: ${facts.notes.join(" | ") || "none"}`,
    `Messages: ${facts.messages.join(" | ") || "none"}`,
  ].join("\n");
}

function greetingFor(tone: AiSalesTone, name: string): string {
  switch (tone) {
    case "friendly":
      return `Hi ${name},`;
    case "professional":
      return `Hello ${name},`;
    case "concise":
      return `${name},`;
    default: {
      const _exhaustive: never = tone;
      return _exhaustive;
    }
  }
}

function closeFor(
  tone: AiSalesTone,
  agentName: string,
  channel: AiSalesChannel,
): string {
  const signOff =
    channel === "email" ? `\n\n${agentName}` : ` — ${agentName}`;
  switch (tone) {
    case "friendly":
      return `Happy to help whenever you are ready.${signOff}`;
    case "professional":
      return `Please let me know a convenient time to continue.${signOff}`;
    case "concise":
      return `Reply if you want to continue.${signOff}`;
    default: {
      const _exhaustive: never = tone;
      return _exhaustive;
    }
  }
}

function purposeCopy(
  facts: GroundedLeadFacts,
  purpose: AiSalesPurpose,
): string {
  const pref = facts.confirmedPreferences[0] ?? facts.inferredInterests[0];
  const property = facts.propertyInterests[0];
  switch (purpose) {
    case "first_contact":
      return pref
        ? `I received your inquiry and noted ${pref}. I can send matching options that stay within what you have shared.`
        : "I received your inquiry. I can help once I know the cities, budget, and timing that matter to you.";
    case "follow_up":
      return facts.lastInteraction
        ? `I am following up on our last conversation: ${facts.lastInteraction}.`
        : "I am following up on your recent activity. Let me know if you would like an update.";
    case "reactivation":
      return "It has been a little while since we last connected. I can send a short update if you are still looking.";
    case "viewing":
      return property
        ? `Would you like to schedule a viewing for ${property}?`
        : "Would you like to schedule a viewing for a property that matches what you have shared?";
    case "property_recommendation":
      return property
        ? `I found ${property}, which lines up with the preferences on file.`
        : "I can send a short list of properties once the key preferences are confirmed.";
    case "seller_follow_up":
      return "I am checking in on your selling plans and can review next steps when you are ready.";
    default: {
      const _exhaustive: never = purpose;
      return _exhaustive;
    }
  }
}

function emailSubject(facts: GroundedLeadFacts, purpose: AiSalesPurpose): string {
  switch (purpose) {
    case "first_contact":
      return `Following up on your inquiry`;
    case "follow_up":
      return `Checking in, ${firstName(facts.displayName)}`;
    case "reactivation":
      return `Still looking?`;
    case "viewing":
      return `Viewing invitation`;
    case "property_recommendation":
      return `A property that matches your search`;
    case "seller_follow_up":
      return `Next steps for your sale`;
    default: {
      const _exhaustive: never = purpose;
      return _exhaustive;
    }
  }
}
