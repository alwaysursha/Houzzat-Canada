import type { LeadStatus, MarketingOutreachClass } from "@prisma/client";
import { SMS_AUTOMATION_KEYS } from "@/lib/sms/automations/constants";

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

export const LEGACY_OUTREACH_SMS_KEYS = [
  SMS_AUTOMATION_KEYS.leadWelcome,
  SMS_AUTOMATION_KEYS.leadInactive14,
  SMS_AUTOMATION_KEYS.leadReturned,
] as const;

export function isContactedOrLater(status: string | null | undefined): boolean {
  return CONTACTED_OR_LATER.includes(status as LeadStatus);
}

export function outreachMustStop(input: {
  leadStatus: string | null | undefined;
  outreachClass: MarketingOutreachClass | null | undefined;
}): boolean {
  if (input.leadStatus === "UNSUBSCRIBED") return true;
  if (!isContactedOrLater(input.leadStatus)) return false;
  const outreachClass = input.outreachClass ?? "NURTURE";
  return OUTREACH_STOP_CLASSES.includes(outreachClass);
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
