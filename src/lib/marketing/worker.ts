import { prisma } from "@/lib/prisma";
import { recordLeadActivityOnce } from "@/lib/crm/record-lead-activity";
import {
  evaluateMarketingEmailSend,
  evaluateMarketingSmsSend,
  type MarketingLeadContact,
} from "@/lib/marketing/consent";
import { exitMarketingEnrollment } from "@/lib/marketing/enrollments";
import { recordMarketingHistory } from "@/lib/marketing/history";
import { readMarketingGlobalControl } from "@/lib/marketing/control";
import { sendMarketingEmail, sendMarketingSms } from "@/lib/marketing/send";
import {
  deliveryAlreadySettled,
  deliveryMustNotResend,
  isEligibleMarketingWorkspaceStatus,
  marketingDeliveryIdempotencyKey,
  workerMaySend,
  type MarketingWorkerResult,
} from "@/lib/marketing/types";

const BATCH_SIZE = 25;

const leadContactSelect = {
  id: true,
  workspaceId: true,
  organizationId: true,
  status: true,
  contactConsentAt: true,
  prospectEmail: true,
  prospectPhone: true,
  prospectPhoneE164: true,
  customer: {
    select: {
      id: true,
      email: true,
      name: true,
      phone: true,
      emailAlertsEnabled: true,
      smsAlertsEnabled: true,
      caslConsentAt: true,
    },
  },
} as const;

async function advanceEnrollment(input: {
  enrollmentId: string;
  workspaceId: string;
  campaignId: string;
  leadId: string;
  nextPosition: number;
  nextDelayMinutes: number | null;
}) {
  if (input.nextDelayMinutes == null) {
    await prisma.marketingEnrollment.update({
      where: { id: input.enrollmentId },
      data: {
        status: "COMPLETED",
        currentStepPosition: input.nextPosition,
        nextRunAt: null,
      },
    });
    return;
  }
  await prisma.marketingEnrollment.update({
    where: { id: input.enrollmentId },
    data: {
      currentStepPosition: input.nextPosition,
      nextRunAt: new Date(Date.now() + input.nextDelayMinutes * 60_000),
    },
  });
}

export async function runMarketingWorkerTick(): Promise<MarketingWorkerResult> {
  const result: MarketingWorkerResult = {
    processed: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
    paused: false,
  };
  const global = await readMarketingGlobalControl();
  if (global.paused) {
    result.paused = true;
    return result;
  }

  const due = await prisma.marketingEnrollment.findMany({
    where: {
      status: "ACTIVE",
      nextRunAt: { lte: new Date() },
      campaign: { status: "ACTIVE" },
    },
    include: {
      campaign: { include: { steps: { orderBy: { position: "asc" } } } },
      lead: { select: leadContactSelect },
      workspace: {
        select: {
          id: true,
          status: true,
          marketingControl: true,
        },
      },
    },
    orderBy: { nextRunAt: "asc" },
    take: BATCH_SIZE,
  });

  for (const enrollment of due) {
    result.processed += 1;
    const workspaceId = enrollment.workspaceId;
    if (enrollment.lead.workspaceId !== workspaceId) {
      await exitMarketingEnrollment({
        workspaceId,
        enrollmentId: enrollment.id,
        reason: "tenant_mismatch",
      });
      result.skipped += 1;
      continue;
    }
    const pause = {
      globalPaused: false,
      workspaceEnabled:
        (enrollment.workspace.marketingControl?.enabled ?? true) &&
        isEligibleMarketingWorkspaceStatus(enrollment.workspace.status),
      workspacePaused: enrollment.workspace.marketingControl?.paused ?? false,
      campaignStatus: enrollment.campaign.status,
    };
    if (!workerMaySend(pause)) {
      result.skipped += 1;
      continue;
    }

    const step = enrollment.campaign.steps.find(
      (row) => row.position === enrollment.currentStepPosition,
    );
    if (!step) {
      await prisma.marketingEnrollment.update({
        where: { id: enrollment.id },
        data: { status: "COMPLETED", nextRunAt: null },
      });
      continue;
    }

    const idempotencyKey = marketingDeliveryIdempotencyKey(
      enrollment.id,
      step.id,
    );
    let delivery = await prisma.marketingDelivery.findUnique({
      where: { idempotencyKey },
    });
    if (!delivery) {
      try {
        delivery = await prisma.marketingDelivery.create({
          data: {
            workspaceId,
            campaignId: enrollment.campaignId,
            enrollmentId: enrollment.id,
            stepId: step.id,
            leadId: enrollment.leadId,
            channel: step.channel,
            status: "PENDING",
            idempotencyKey,
          },
        });
      } catch {
        delivery = await prisma.marketingDelivery.findUnique({
          where: { idempotencyKey },
        });
      }
    }
    if (!delivery) {
      result.failed += 1;
      continue;
    }
    if (deliveryAlreadySettled(delivery.status)) {
      const next = enrollment.campaign.steps.find(
        (row) => row.position === enrollment.currentStepPosition + 1,
      );
      await advanceEnrollment({
        enrollmentId: enrollment.id,
        workspaceId,
        campaignId: enrollment.campaignId,
        leadId: enrollment.leadId,
        nextPosition: enrollment.currentStepPosition + 1,
        nextDelayMinutes: next ? next.delayMinutes : null,
      });
      result.skipped += 1;
      continue;
    }
    if (deliveryMustNotResend(delivery.status)) {
      result.skipped += 1;
      continue;
    }

    const claimed = await prisma.marketingDelivery.updateMany({
      where: { id: delivery.id, status: { in: ["PENDING", "FAILED"] } },
      data: { status: "SENDING" },
    });
    if (claimed.count !== 1) {
      result.skipped += 1;
      continue;
    }

    const lead = enrollment.lead as MarketingLeadContact & {
      organizationId: string | null;
    };
    const decision =
      step.channel === "EMAIL"
        ? await evaluateMarketingEmailSend({ workspaceId, lead })
        : await evaluateMarketingSmsSend({
            workspaceId,
            lead,
            body: step.body,
          });

    if (!decision.ok) {
      await prisma.marketingDelivery.update({
        where: { id: delivery.id },
        data: { status: "SKIPPED", skipReason: decision.reason },
      });
      await recordMarketingHistory({
        workspaceId,
        campaignId: enrollment.campaignId,
        enrollmentId: enrollment.id,
        deliveryId: delivery.id,
        leadId: enrollment.leadId,
        channel: step.channel,
        kind: "skipped",
        summary: `Step skipped: ${decision.reason}`,
      });
      if (decision.exitEnrollment) {
        await exitMarketingEnrollment({
          workspaceId,
          enrollmentId: enrollment.id,
          reason: decision.reason,
        });
      } else {
        const next = enrollment.campaign.steps.find(
          (row) => row.position === enrollment.currentStepPosition + 1,
        );
        await advanceEnrollment({
          enrollmentId: enrollment.id,
          workspaceId,
          campaignId: enrollment.campaignId,
          leadId: enrollment.leadId,
          nextPosition: enrollment.currentStepPosition + 1,
          nextDelayMinutes: next ? next.delayMinutes : null,
        });
      }
      result.skipped += 1;
      continue;
    }

    const sendResult =
      step.channel === "EMAIL"
        ? await sendMarketingEmail({
            workspaceId,
            lead,
            subject: step.subject?.trim() || enrollment.campaign.name,
            body: step.body,
          })
        : await sendMarketingSms({
            workspaceId,
            lead,
            body: step.body,
          });

    if (!sendResult.ok) {
      const retryLater =
        sendResult.reason === "ALLOWANCE_EXCEEDED" ||
        sendResult.reason === "ALLOWANCE_NOT_CONFIGURED" ||
        sendResult.reason === "delivery_unavailable";
      await prisma.marketingDelivery.update({
        where: { id: delivery.id },
        data: {
          status: retryLater ? "PENDING" : "FAILED",
          errorCode: sendResult.reason,
        },
      });
      await recordMarketingHistory({
        workspaceId,
        campaignId: enrollment.campaignId,
        enrollmentId: enrollment.id,
        deliveryId: delivery.id,
        leadId: enrollment.leadId,
        channel: step.channel,
        kind: "failed",
        summary: `Step failed: ${sendResult.reason}`,
      });
      if (retryLater) {
        await prisma.marketingEnrollment.update({
          where: { id: enrollment.id },
          data: { nextRunAt: new Date(Date.now() + 10 * 60_000) },
        });
      }
      result.failed += 1;
      continue;
    }

    await prisma.marketingDelivery.update({
      where: { id: delivery.id },
      data: {
        status: "SENT",
        providerId: sendResult.providerId,
        sentAt: new Date(),
      },
    });
    await recordMarketingHistory({
      workspaceId,
      campaignId: enrollment.campaignId,
      enrollmentId: enrollment.id,
      deliveryId: delivery.id,
      leadId: enrollment.leadId,
      channel: step.channel,
      kind: step.channel === "EMAIL" ? "email_sent" : "sms_sent",
      summary:
        step.channel === "EMAIL"
          ? `Marketing email sent: ${step.subject ?? enrollment.campaign.name}`
          : "Marketing SMS sent",
    });
    if (step.channel === "EMAIL") {
      await recordLeadActivityOnce({
        leadId: enrollment.leadId,
        type: "EMAIL",
        body: step.subject ?? enrollment.campaign.name,
        dedupeKey: `marketing-email:${idempotencyKey}`,
        meta: { campaignId: enrollment.campaignId, marketing: true },
      });
    }
    const next = enrollment.campaign.steps.find(
      (row) => row.position === enrollment.currentStepPosition + 1,
    );
    await advanceEnrollment({
      enrollmentId: enrollment.id,
      workspaceId,
      campaignId: enrollment.campaignId,
      leadId: enrollment.leadId,
      nextPosition: enrollment.currentStepPosition + 1,
      nextDelayMinutes: next ? next.delayMinutes : null,
    });
    result.sent += 1;
  }

  return result;
}
