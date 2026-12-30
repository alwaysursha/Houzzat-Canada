import {
  buildCustomerPreferenceEmailChrome,
  preferenceFooterFields,
} from "@/lib/communications/preference-email-chrome";
import { sendAndLogClientEmail } from "@/lib/email/client-send";
import { renderAgentMessageEmail } from "@/lib/email/templates";
import { resolveLeadCustomerEmailChrome } from "@/lib/email/tenant-email-brand";
import { recordLeadActivityOnce } from "@/lib/crm/record-lead-activity";
import { sendSms } from "@/lib/sms/transport";
import { recordSmsUsageEvent } from "@/lib/sms/usage";
import type { MarketingLeadContact } from "@/lib/marketing/consent";
import {
  resolveLeadMarketingEmail,
  resolveLeadMarketingPhone,
} from "@/lib/marketing/consent";

export async function sendMarketingEmail(input: {
  workspaceId: string;
  lead: MarketingLeadContact & { organizationId?: string | null };
  subject: string;
  body: string;
  sentById?: string | null;
  logToCrm?: boolean;
}): Promise<{ ok: true; providerId: string | null } | { ok: false; reason: string }> {
  const to = resolveLeadMarketingEmail(input.lead);
  if (!to) return { ok: false, reason: "missing_email" };
  const chrome =
    input.lead.customer?.id
      ? await buildCustomerPreferenceEmailChrome({
          userId: input.lead.customer.id,
          workspaceId: input.workspaceId,
          email: to,
        })
      : null;
  const leadMail = await resolveLeadCustomerEmailChrome({
    workspaceId: input.workspaceId,
    leadId: input.lead.id,
    customerId: input.lead.customer?.id,
  });
  const rendered = {
    ...renderAgentMessageEmail({
      name: input.lead.customer?.name ?? null,
      subject: input.subject,
      body: input.body,
      ...preferenceFooterFields(chrome),
      ...(leadMail?.chrome ?? {}),
    }),
    kind: "marketing_campaign",
  };
  const result = await sendAndLogClientEmail({
    to,
    rendered,
    stream: "notify",
    customerId: input.lead.customer?.id,
    leadId: input.lead.id,
    sentById: input.sentById ?? null,
    organizationId: input.lead.organizationId ?? null,
    replyTo: leadMail?.replyTo ?? null,
    communicationCategory: "marketing",
    logToCrm: input.logToCrm !== false,
  });
  if (!result.ok) return { ok: false, reason: result.error };
  if (result.status === "suppressed") {
    return { ok: false, reason: result.reason ?? "suppressed" };
  }
  if (result.status === "skipped") {
    return { ok: false, reason: "delivery_unavailable" };
  }
  return { ok: true, providerId: result.providerId ?? null };
}

export async function sendMarketingSms(input: {
  workspaceId: string;
  lead: MarketingLeadContact;
  body: string;
  logToCrm?: boolean;
}): Promise<{ ok: true; providerId: string } | { ok: false; reason: string }> {
  const to = resolveLeadMarketingPhone(input.lead);
  if (!to) return { ok: false, reason: "missing_phone" };
  const sent = await sendSms({
    to,
    body: input.body,
    workspaceId: input.workspaceId,
    smsClass: "marketing",
  });
  if (sent.status === "skipped") return { ok: false, reason: sent.reason };
  if (sent.status !== "sent") return { ok: false, reason: "sms_send_failed" };
  await recordSmsUsageEvent({
    workspaceId: input.workspaceId,
    category: "AUTOMATION",
    recipientType: "LEAD",
    twilioMessageSid: sent.sid,
    body: input.body,
    segmentCount: sent.numSegments ?? null,
    segmentCountSource: sent.numSegments ? "PROVIDER" : "ESTIMATED",
  });
  if (input.logToCrm !== false) {
    await recordLeadActivityOnce({
      leadId: input.lead.id,
      type: "SMS",
      body: input.body,
      dedupeKey: `marketing-sms:${sent.sid}`,
      meta: { twilioMessageSid: sent.sid, marketing: true },
    });
  }
  return { ok: true, providerId: sent.sid };
}
