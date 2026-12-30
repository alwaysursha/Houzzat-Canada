import { sendRenderedEmail } from "@/lib/email/send";
import { renderAgentMessageEmail } from "@/lib/email/templates";
import { resolveLeadCustomerEmailChrome } from "@/lib/email/tenant-email-brand";
import { sendSms } from "@/lib/sms/transport";
import { MarketingActionError, getMarketingCampaign } from "@/lib/marketing/campaigns";
import {
  designatedMarketingTestEmail,
  designatedMarketingTestPhone,
} from "@/lib/marketing/test-contacts";

export async function sendMarketingTestStep(input: {
  workspaceId: string;
  campaignId: string;
  stepPosition: number;
}) {
  const campaign = await getMarketingCampaign(input.workspaceId, input.campaignId);
  const step = campaign.steps.find((row) => row.position === input.stepPosition);
  if (!step) {
    throw new MarketingActionError("Step not found", 404, "STEP_NOT_FOUND");
  }
  if (step.channel === "TASK") {
    throw new MarketingActionError(
      "Internal task steps cannot be test-sent",
      400,
      "TASK_STEP",
    );
  }
  if (step.channel === "EMAIL") {
    const to = designatedMarketingTestEmail();
    if (!to) {
      throw new MarketingActionError(
        "Set MARKETING_TEST_EMAIL before sending a test email",
        409,
        "TEST_CONTACT_UNSET",
      );
    }
    const chrome = await resolveLeadCustomerEmailChrome({
      workspaceId: input.workspaceId,
    });
    const rendered = {
      ...renderAgentMessageEmail({
        name: "Test contact",
        subject: `[Test] ${step.subject ?? campaign.name}`,
        body: step.body,
        ...(chrome?.chrome ?? {}),
      }),
      kind: "marketing_campaign",
    };
    const result = await sendRenderedEmail({
      to,
      rendered,
      stream: "notify",
      replyTo: chrome?.replyTo ?? null,
    });
    if (!result.ok || result.status !== "sent") {
      throw new MarketingActionError(
        result.ok ? result.status : result.error,
        502,
        "TEST_SEND_FAILED",
      );
    }
    return { channel: "EMAIL" as const, to };
  }
  const to = designatedMarketingTestPhone();
  if (!to) {
    throw new MarketingActionError(
      "Set MARKETING_TEST_PHONE before sending a test SMS",
      409,
      "TEST_CONTACT_UNSET",
    );
  }
  const sent = await sendSms({
    to,
    body: step.body,
    workspaceId: input.workspaceId,
    smsClass: "marketing",
  });
  if (sent.status !== "sent") {
    throw new MarketingActionError(
      sent.status === "skipped" ? sent.reason : "sms_send_failed",
      502,
      "TEST_SEND_FAILED",
    );
  }
  return { channel: "SMS" as const, to };
}
