import type {
  LeadStatus,
  MarketingOutreachClass,
  MarketingTriggerKind,
} from "@prisma/client";
import { SMS_AUTOMATION_KEYS } from "@/lib/sms/automations/constants";
import { PLATFORM_LIBRARY_DEFAULTS } from "@/lib/marketing/library-defaults";

export const CONTACTED_OR_LATER: readonly LeadStatus[] = [
  "CONTACTED",
  "APPT_SET",
  "APPT_MET",
  "ACTIVE_CLIENT",
  "PENDING_CLIENT",
  "PAST_CLIENT",
  "UNSUBSCRIBED",
];

export const OUTREACH_STOP_CLASSES: readonly MarketingOutreachClass[] = [
  "INTRODUCTORY",
  "FOLLOW_UP",
  "NURTURE",
];

export const VERIFIED_MARKETING_EVENTS = ["HOME_VALUATION", "OPEN_HOUSE"] as const;

export const LEGACY_OUTREACH_SMS_KEYS = [
  SMS_AUTOMATION_KEYS.leadWelcome,
  SMS_AUTOMATION_KEYS.leadInactive14,
  SMS_AUTOMATION_KEYS.leadReturned,
] as const;

export type CampaignPurposeInput = {
  libraryKey?: string | null;
  pipelineStage?: LeadStatus | string | null;
  triggerKind?: MarketingTriggerKind | string | null;
  triggerEvent?: string | null;
  outreachClass?: MarketingOutreachClass | string | null;
};

export function isContactedOrLater(status: string | null | undefined): boolean {
  return CONTACTED_OR_LATER.includes(status as LeadStatus);
}

export function libraryCampaignDefault(libraryKey: string | null | undefined) {
  if (!libraryKey) return null;
  return (
    PLATFORM_LIBRARY_DEFAULTS.find((item) => item.libraryKey === libraryKey) ??
    null
  );
}

function asLeadStatus(
  stage: LeadStatus | string | null | undefined,
): LeadStatus | null {
  switch (stage) {
    case "NEW_LEAD":
    case "ATTEMPTED_CONTACT":
    case "CONTACTED":
    case "APPT_SET":
    case "APPT_MET":
    case "ACTIVE_CLIENT":
    case "PENDING_CLIENT":
    case "PAST_CLIENT":
    case "UNSUBSCRIBED":
      return stage;
    case null:
    case undefined:
    case "":
      return null;
    default:
      return null;
  }
}

function outreachClassForStage(
  stage: LeadStatus | string | null | undefined,
): MarketingOutreachClass {
  const resolved = asLeadStatus(stage);
  switch (resolved) {
    case "NEW_LEAD":
      return "INTRODUCTORY";
    case "ATTEMPTED_CONTACT":
      return "FOLLOW_UP";
    case "CONTACTED":
      return "NURTURE";
    case "APPT_SET":
    case "APPT_MET":
    case "ACTIVE_CLIENT":
    case "PENDING_CLIENT":
      return "SERVICE";
    case "PAST_CLIENT":
      return "RELATIONSHIP";
    case "UNSUBSCRIBED":
    case null:
      return "NURTURE";
    default: {
      const exhaustive: never = resolved;
      return exhaustive;
    }
  }
}

/**
 * Server-side campaign purpose. Tenant SERVICE/RELATIONSHIP labels are ignored.
 * Library copies keep the published platform purpose for that libraryKey.
 */
export function resolveCampaignOutreachClass(
  campaign: CampaignPurposeInput,
): MarketingOutreachClass {
  const library = libraryCampaignDefault(campaign.libraryKey);
  if (library) return library.outreachClass;
  return outreachClassForStage(campaign.pipelineStage);
}

export function outreachMustStop(input: {
  leadStatus: string | null | undefined;
  outreachClass?: MarketingOutreachClass | null | undefined;
  libraryKey?: string | null;
  pipelineStage?: LeadStatus | string | null;
  triggerKind?: MarketingTriggerKind | string | null;
  triggerEvent?: string | null;
}): boolean {
  if (input.leadStatus === "UNSUBSCRIBED") return true;
  if (!isContactedOrLater(input.leadStatus)) return false;
  const outreachClass = resolveCampaignOutreachClass(input);
  return OUTREACH_STOP_CLASSES.includes(outreachClass);
}

export function isVerifiedMarketingEvent(
  event: string | null | undefined,
): boolean {
  return (VERIFIED_MARKETING_EVENTS as readonly string[]).includes(event ?? "");
}

export function eventTriggerMayActivate(campaign: CampaignPurposeInput): boolean {
  if (campaign.triggerKind !== "EVENT") return true;
  const library = libraryCampaignDefault(campaign.libraryKey);
  if (library && !library.triggerActive) return false;
  return isVerifiedMarketingEvent(campaign.triggerEvent);
}

export function eventTriggerMayFire(
  campaign: CampaignPurposeInput,
  leadSource: string | null | undefined,
): boolean {
  if (campaign.triggerKind !== "EVENT") return true;
  if (!eventTriggerMayActivate(campaign)) return false;
  return Boolean(campaign.triggerEvent) && leadSource === campaign.triggerEvent;
}

function purposeAllowedOnStage(
  outreachClass: MarketingOutreachClass,
  stage: LeadStatus,
): boolean {
  switch (stage) {
    case "NEW_LEAD":
      return outreachClass === "INTRODUCTORY" || outreachClass === "FOLLOW_UP";
    case "ATTEMPTED_CONTACT":
      return outreachClass === "FOLLOW_UP" || outreachClass === "NURTURE";
    case "CONTACTED":
      return outreachClass === "SERVICE";
    case "APPT_SET":
    case "APPT_MET":
    case "ACTIVE_CLIENT":
    case "PENDING_CLIENT":
      return outreachClass === "SERVICE";
    case "PAST_CLIENT":
      return outreachClass === "RELATIONSHIP";
    case "UNSUBSCRIBED":
      return false;
    default: {
      const exhaustive: never = stage;
      return exhaustive;
    }
  }
}

export function campaignEligibleForStage(
  campaign: CampaignPurposeInput,
  stage: LeadStatus | string,
): boolean {
  const resolvedStage = asLeadStatus(stage);
  if (!resolvedStage || resolvedStage === "UNSUBSCRIBED") return false;
  if (campaign.pipelineStage && campaign.pipelineStage !== resolvedStage) {
    return false;
  }
  if (!eventTriggerMayActivate(campaign)) return false;
  return purposeAllowedOnStage(
    resolveCampaignOutreachClass(campaign),
    resolvedStage,
  );
}

export function isLegacyOutreachSmsKey(key: string): boolean {
  return (LEGACY_OUTREACH_SMS_KEYS as readonly string[]).includes(key);
}

export function leadAllowsLegacyOutreachSms(
  status: string | null | undefined,
): boolean {
  if (!status) return true;
  return status === "NEW_LEAD" || status === "ATTEMPTED_CONTACT";
}

export function quietHoursDelayMinutes(input: {
  now: Date;
  start: number | null | undefined;
  end: number | null | undefined;
  timeZone?: string | null;
}): number | null {
  if (input.start == null || input.end == null || input.start === input.end) {
    return null;
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: input.timeZone || "America/Toronto",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(input.now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(
    parts.find((part) => part.type === "minute")?.value ?? "0",
  );
  const current = hour * 60 + minute;
  const wraps = input.start > input.end;
  const inside = wraps
    ? current >= input.start || current < input.end
    : current >= input.start && current < input.end;
  if (!inside) return null;
  const end = input.end;
  const delta = end > current ? end - current : 24 * 60 - current + end;
  return Math.max(1, delta);
}

export function pipelineIntentKey(
  intent: string | null | undefined,
): "BUYER" | "SELLER" | "ANY" {
  if (intent === "BUYER" || intent === "SELLER") return intent;
  return "ANY";
}
