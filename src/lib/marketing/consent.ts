import {
  crmOptionalEmailDenied,
  loadCategoryEmailEnabled,
} from "@/lib/communications/category-email-gate";
import { isPhoneSuppressed } from "@/lib/sms/suppression";
import { normalizeToE164 } from "@/lib/sms/e164";
import {
  inspectSmsAllowance,
  SMS_AUTOMATION_USAGE_CATEGORIES,
} from "@/lib/sms/usage";
import { estimateSmsSegmentCount } from "@/lib/sms/segments";
import type { MarketingSendDecision } from "@/lib/marketing/types";

export type MarketingLeadContact = {
  id: string;
  workspaceId: string | null;
  status: string;
  contactConsentAt: Date | null;
  prospectName?: string | null;
  prospectEmail: string | null;
  prospectPhone: string | null;
  prospectPhoneE164: string | null;
  assignedAgentId?: string | null;
  customer: {
    id: string;
    email: string | null;
    name: string | null;
    phone: string | null;
    emailAlertsEnabled: boolean;
    smsAlertsEnabled: boolean;
    caslConsentAt: Date | null;
  } | null;
};

export function resolveLeadMarketingEmail(
  lead: MarketingLeadContact,
): string | null {
  const email = lead.customer?.email?.trim() || lead.prospectEmail?.trim() || "";
  return email.includes("@") ? email.toLowerCase() : null;
}

export function resolveLeadMarketingPhone(
  lead: MarketingLeadContact,
): string | null {
  return (
    normalizeToE164(lead.prospectPhoneE164) ||
    normalizeToE164(lead.customer?.phone) ||
    normalizeToE164(lead.prospectPhone)
  );
}

export async function evaluateMarketingEmailSend(input: {
  workspaceId: string;
  lead: MarketingLeadContact;
}): Promise<MarketingSendDecision> {
  if (input.lead.workspaceId !== input.workspaceId) {
    return { ok: false, reason: "tenant_mismatch", exitEnrollment: true };
  }
  if (input.lead.status === "UNSUBSCRIBED") {
    return { ok: false, reason: "unsubscribed", exitEnrollment: true };
  }
  const to = resolveLeadMarketingEmail(input.lead);
  if (!to) {
    return { ok: false, reason: "missing_email", exitEnrollment: false };
  }
  const categoryEnabled = input.lead.customer?.id
    ? await loadCategoryEmailEnabled(input.lead.customer.id, "marketing")
    : true;
  const denied = crmOptionalEmailDenied({
    contactConsentAt: input.lead.contactConsentAt,
    caslConsentAt: input.lead.customer?.caslConsentAt ?? null,
    emailAlertsEnabled: input.lead.customer?.emailAlertsEnabled,
    categoryEnabled,
  });
  if (denied) {
    return {
      ok: false,
      reason: denied,
      exitEnrollment: denied === "consent" || denied === "category_off",
    };
  }
  return { ok: true };
}

export async function evaluateMarketingSmsSend(input: {
  workspaceId: string;
  lead: MarketingLeadContact;
  body: string;
}): Promise<MarketingSendDecision> {
  if (input.lead.workspaceId !== input.workspaceId) {
    return { ok: false, reason: "tenant_mismatch", exitEnrollment: true };
  }
  if (input.lead.status === "UNSUBSCRIBED") {
    return { ok: false, reason: "unsubscribed", exitEnrollment: true };
  }
  const consented =
    Boolean(input.lead.contactConsentAt) ||
    Boolean(input.lead.customer?.caslConsentAt);
  if (!consented) {
    return { ok: false, reason: "consent", exitEnrollment: true };
  }
  if (input.lead.customer && input.lead.customer.smsAlertsEnabled === false) {
    return { ok: false, reason: "sms_alerts_off", exitEnrollment: true };
  }
  const to = resolveLeadMarketingPhone(input.lead);
  if (!to) {
    return { ok: false, reason: "missing_phone", exitEnrollment: false };
  }
  if (await isPhoneSuppressed(input.workspaceId, to)) {
    return { ok: false, reason: "suppressed", exitEnrollment: true };
  }
  const allowance = await inspectSmsAllowance(input.workspaceId, {
    requestedSegments: Math.max(1, estimateSmsSegmentCount(input.body)),
    categories: SMS_AUTOMATION_USAGE_CATEGORIES,
  });
  if (!allowance.permitted) {
    return {
      ok: false,
      reason: allowance.reason ?? "ALLOWANCE_NOT_CONFIGURED",
      exitEnrollment: false,
    };
  }
  return { ok: true };
}
