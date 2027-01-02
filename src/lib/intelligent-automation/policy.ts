/**
 * Intelligent Follow-up Automation policy. Pure functions, no Prisma.
 * Unread is not the same as unanswered: reading a message is not a reply.
 */

import { INTELLIGENCE_HOT_MIN } from "@/lib/agent/lead-intelligence";
import { isContactedOrLater } from "@/lib/marketing/policy";
import { quietHoursDelayMinutes } from "@/lib/marketing/policy";

export const INTELLIGENT_AUTOMATION_RULE_KEYS = [
  "new_lead_uncontacted",
  "hot_threshold",
  "reactivated",
  "unanswered_chat_sms",
  "multiple_saved_properties",
  "viewing_request",
  "seller_valuation",
  "overdue_follow_up",
  "daily_priority_summary",
  "new_high_match",
  "price_reduction_interest",
  "high_intent_reactivation",
  "property_specific_follow_up",
] as const;

export type IntelligentAutomationRuleKey =
  (typeof INTELLIGENT_AUTOMATION_RULE_KEYS)[number];

export type IntelligentAutomationRuleDefault = {
  key: IntelligentAutomationRuleKey;
  label: string;
  description: string;
  delayMinutes: number;
  cooldownMinutes: number;
  createTask: boolean;
  notifyStaff: boolean;
  taskType: "CALL" | "EMAIL" | "TODO";
  dueMinutes: number;
  threshold: number | null;
  serviceFlow: boolean;
};

export const INTELLIGENT_AUTOMATION_DEFAULTS: readonly IntelligentAutomationRuleDefault[] =
  [
    {
      key: "new_lead_uncontacted",
      label: "New lead not contacted",
      description:
        "Create a follow-up task when a new lead is still uncontacted after the delay.",
      delayMinutes: 60,
      cooldownMinutes: 1440,
      createTask: true,
      notifyStaff: false,
      taskType: "CALL",
      dueMinutes: 30,
      threshold: null,
      serviceFlow: false,
    },
    {
      key: "hot_threshold",
      label: "Lead crosses Hot intelligence",
      description:
        "Create a follow-up task when a lead reaches the existing Hot intelligence threshold.",
      delayMinutes: 0,
      cooldownMinutes: 1440,
      createTask: true,
      notifyStaff: false,
      taskType: "TODO",
      dueMinutes: 60,
      threshold: INTELLIGENCE_HOT_MIN,
      serviceFlow: false,
    },
    {
      key: "reactivated",
      label: "Lead reactivated after inactivity",
      description:
        "Create a follow-up task when a previously quiet lead becomes active again.",
      delayMinutes: 0,
      cooldownMinutes: 1440,
      createTask: true,
      notifyStaff: false,
      taskType: "TODO",
      dueMinutes: 60,
      threshold: null,
      serviceFlow: false,
    },
    {
      key: "unanswered_chat_sms",
      label: "Unanswered customer chat or SMS",
      description:
        "Create a follow-up task when the latest customer chat or SMS has no agent reply. Reading is not a reply.",
      delayMinutes: 30,
      cooldownMinutes: 240,
      createTask: true,
      notifyStaff: false,
      taskType: "TODO",
      dueMinutes: 30,
      threshold: null,
      serviceFlow: true,
    },
    {
      key: "multiple_saved_properties",
      label: "Multiple recently saved properties",
      description:
        "Create a follow-up task when a lead saves several homes in a short window.",
      delayMinutes: 0,
      cooldownMinutes: 1440,
      createTask: true,
      notifyStaff: false,
      taskType: "TODO",
      dueMinutes: 120,
      threshold: 3,
      serviceFlow: false,
    },
    {
      key: "viewing_request",
      label: "Viewing request",
      description:
        "Create a follow-up task for a verified viewing or showing request.",
      delayMinutes: 0,
      cooldownMinutes: 1440,
      createTask: true,
      notifyStaff: false,
      taskType: "CALL",
      dueMinutes: 30,
      threshold: null,
      serviceFlow: true,
    },
    {
      key: "seller_valuation",
      label: "Seller home valuation request",
      description:
        "Create a follow-up task for a verified seller home valuation request.",
      delayMinutes: 0,
      cooldownMinutes: 1440,
      createTask: true,
      notifyStaff: false,
      taskType: "CALL",
      dueMinutes: 60,
      threshold: null,
      serviceFlow: true,
    },
    {
      key: "overdue_follow_up",
      label: "Overdue follow-up task",
      description:
        "Create a follow-up task when an existing CRM task is overdue and no matching open follow-up exists.",
      delayMinutes: 0,
      cooldownMinutes: 1440,
      createTask: true,
      notifyStaff: false,
      taskType: "TODO",
      dueMinutes: 60,
      threshold: null,
      serviceFlow: true,
    },
    {
      key: "daily_priority_summary",
      label: "Daily agent priority summary",
      description:
        "Notify each assigned agent once per day with their current priority follow-up count.",
      delayMinutes: 0,
      cooldownMinutes: 1440,
      createTask: false,
      notifyStaff: true,
      taskType: "TODO",
      dueMinutes: 0,
      threshold: null,
      serviceFlow: false,
    },
    {
      key: "new_high_match",
      label: "New high-match property recommendations",
      description:
        "Create an agent review task when a new entitled listing strongly matches a buyer. Customer email and SMS are not sent.",
      delayMinutes: 0,
      cooldownMinutes: 1440,
      createTask: true,
      notifyStaff: true,
      taskType: "TODO",
      dueMinutes: 120,
      threshold: 70,
      serviceFlow: false,
    },
    {
      key: "price_reduction_interest",
      label: "Price reductions on properties of interest",
      description:
        "Create an agent review task when a saved or viewed listing has a verified price reduction.",
      delayMinutes: 0,
      cooldownMinutes: 1440,
      createTask: true,
      notifyStaff: true,
      taskType: "TODO",
      dueMinutes: 120,
      threshold: null,
      serviceFlow: false,
    },
    {
      key: "high_intent_reactivation",
      label: "High-intent buyer reactivation",
      description:
        "Create an agent review task when a high purchase-intent buyer returns after inactivity.",
      delayMinutes: 0,
      cooldownMinutes: 1440,
      createTask: true,
      notifyStaff: true,
      taskType: "TODO",
      dueMinutes: 60,
      threshold: 60,
      serviceFlow: false,
    },
    {
      key: "property_specific_follow_up",
      label: "Property-specific follow-up suggestions",
      description:
        "Create an agent review task when a buyer repeatedly views or requests a viewing for one property.",
      delayMinutes: 0,
      cooldownMinutes: 1440,
      createTask: true,
      notifyStaff: true,
      taskType: "TODO",
      dueMinutes: 60,
      threshold: null,
      serviceFlow: false,
    },
  ];

export function defaultRuleFor(
  key: string,
): IntelligentAutomationRuleDefault | null {
  return (
    INTELLIGENT_AUTOMATION_DEFAULTS.find((item) => item.key === key) ?? null
  );
}

export function isIntelligentAutomationRuleKey(
  value: string,
): value is IntelligentAutomationRuleKey {
  return (INTELLIGENT_AUTOMATION_RULE_KEYS as readonly string[]).includes(value);
}

export function isUnansweredCustomerMessage(input: {
  lastCustomerAt: Date | null;
  lastAgentAt: Date | null;
}): boolean {
  if (!input.lastCustomerAt) return false;
  if (!input.lastAgentAt) return true;
  return input.lastAgentAt < input.lastCustomerAt;
}

export function isUnreadDistinctFromUnanswered(input: {
  lastCustomerAt: Date | null;
  lastAgentAt: Date | null;
  agentLastReadAt: Date | null;
}): { unread: boolean; unanswered: boolean } {
  const unanswered = isUnansweredCustomerMessage(input);
  const unread = Boolean(
    input.lastCustomerAt &&
      (!input.agentLastReadAt || input.agentLastReadAt < input.lastCustomerAt),
  );
  return { unread, unanswered };
}

export function leadEligibleForAutomation(input: {
  status: string | null | undefined;
  serviceFlow: boolean;
}): { ok: true } | { ok: false; reason: string } {
  if (!input.status) return { ok: false, reason: "MISSING_STATUS" };
  if (input.status === "UNSUBSCRIBED" && !input.serviceFlow) {
    return { ok: false, reason: "UNSUBSCRIBED" };
  }
  if (!input.serviceFlow && isContactedOrLater(input.status)) {
    return { ok: false, reason: "CONTACTED_POLICY" };
  }
  return { ok: true };
}

export function triggerIsAfterActivation(input: {
  triggerAt: Date;
  activatedAt: Date | null;
}): boolean {
  if (!input.activatedAt) return false;
  return input.triggerAt.getTime() >= input.activatedAt.getTime();
}

export function automationTaskMarker(ruleKey: string): string {
  return `automation:${ruleKey}`;
}

export function existingTaskBlocksAutomation(input: {
  title: string;
  body: string | null | undefined;
  ruleKey: string;
  plannedTitle: string;
}): boolean {
  const marker = automationTaskMarker(input.ruleKey);
  if (input.body?.includes(marker)) return true;
  if (input.title.trim() === input.plannedTitle.trim()) return true;
  return false;
}

export function inQuietHours(input: {
  now: Date;
  start: number | null | undefined;
  end: number | null | undefined;
  timeZone?: string | null;
}): boolean {
  return quietHoursDelayMinutes(input) != null;
}

export function automationIdempotencyKey(parts: {
  workspaceId: string;
  ruleKey: string;
  subjectId: string;
  stamp: string;
}): string {
  return `${parts.workspaceId}:${parts.ruleKey}:${parts.subjectId}:${parts.stamp}`;
}

export function dayStamp(now: Date, timeZone = "America/Toronto"): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
