import { prisma } from "@/lib/prisma";
import { userIsTechnicalStaff } from "@/lib/technical-support/credentials";
import { canAccessLead, type AgentOrgContext } from "@/lib/agent";
import { MarketingActionError } from "@/lib/marketing/campaigns";
import { recordMarketingHistory } from "@/lib/marketing/history";
import { recordLeadActivityOnce } from "@/lib/crm/record-lead-activity";
import {
  eventTriggerMayActivate,
  outreachMustStop,
} from "@/lib/marketing/policy";

export async function enrollLeadInCampaign(input: {
  ctx: AgentOrgContext;
  workspaceId: string;
  campaignId: string;
  leadId: string;
}) {
  const campaign = await prisma.marketingCampaign.findFirst({
    where: { id: input.campaignId, workspaceId: input.workspaceId },
    include: { steps: { orderBy: { position: "asc" } } },
  });
  if (!campaign) {
    throw new MarketingActionError("Campaign not found", 404, "NOT_FOUND");
  }
  if (campaign.status === "ARCHIVED") {
    throw new MarketingActionError("Archived campaigns cannot enroll leads", 409, "ARCHIVED");
  }
  const lead = await prisma.lead.findFirst({
    where: { id: input.leadId, workspaceId: input.workspaceId },
    select: {
      id: true,
      organizationId: true,
      workspaceId: true,
      assignedAgentId: true,
      status: true,
      customerId: true,
    },
  });
  if (!lead || !canAccessLead(input.ctx, lead)) {
    throw new MarketingActionError("Lead not found", 404, "LEAD_NOT_FOUND");
  }
  if (lead.customerId && (await userIsTechnicalStaff(lead.customerId))) {
    throw new MarketingActionError(
      "Technical staff accounts cannot be enrolled in customer marketing",
      403,
      "TECHNICAL_STAFF",
    );
  }
  if (lead.status === "UNSUBSCRIBED") {
    throw new MarketingActionError("Unsubscribed leads cannot be enrolled", 409, "UNSUBSCRIBED");
  }
  if (
    outreachMustStop({
      leadStatus: lead.status,
      libraryKey: campaign.libraryKey,
      pipelineStage: campaign.pipelineStage,
      triggerKind: campaign.triggerKind,
      triggerEvent: campaign.triggerEvent,
    })
  ) {
    throw new MarketingActionError(
      "Contacted leads cannot be enrolled in introductory, follow-up, or nurturing campaigns",
      409,
      "CONTACTED_POLICY",
    );
  }
  if (!eventTriggerMayActivate(campaign)) {
    throw new MarketingActionError(
      "This campaign trigger is inactive until a verified event exists",
      409,
      "TRIGGER_INACTIVE",
    );
  }
  const existing = await prisma.marketingEnrollment.findUnique({
    where: {
      campaignId_leadId: { campaignId: campaign.id, leadId: lead.id },
    },
  });
  if (existing && existing.status === "ACTIVE") {
    return existing;
  }
  const currentSteps = campaign.steps.filter(
    (step) => step.version === campaign.version,
  );
  const firstDelay = currentSteps[0]?.delayMinutes ?? 0;
  const nextRunAt =
    campaign.status === "ACTIVE"
      ? new Date(Date.now() + firstDelay * 60_000)
      : null;
  const enrollment = existing
    ? await prisma.marketingEnrollment.update({
        where: { id: existing.id },
        data: {
          status: "ACTIVE",
          currentStepPosition: 0,
          nextRunAt,
          enrolledAt: new Date(),
          enrolledByUserId: input.ctx.user.id,
          campaignVersion: campaign.version,
          enrollReason: "manual",
          pausedAt: null,
          exitedAt: null,
          exitReason: null,
        },
      })
    : await prisma.marketingEnrollment.create({
        data: {
          workspaceId: input.workspaceId,
          campaignId: campaign.id,
          leadId: lead.id,
          status: "ACTIVE",
          currentStepPosition: 0,
          campaignVersion: campaign.version,
          enrollReason: "manual",
          nextRunAt,
          enrolledByUserId: input.ctx.user.id,
        },
      });
  await recordMarketingHistory({
    workspaceId: input.workspaceId,
    campaignId: campaign.id,
    enrollmentId: enrollment.id,
    leadId: lead.id,
    kind: "enrolled",
    summary: `Lead enrolled in ${campaign.name}`,
  });
  await recordLeadActivityOnce({
    leadId: lead.id,
    userId: input.ctx.user.id,
    type: "MARKETING_ENROLLED",
    body: `Enrolled in ${campaign.name}`,
    dedupeKey: `marketing-enroll:${enrollment.id}:${enrollment.enrolledAt.toISOString()}`,
    meta: { campaignId: campaign.id, enrollmentId: enrollment.id },
  });
  return enrollment;
}

export async function exitMarketingEnrollment(input: {
  workspaceId: string;
  enrollmentId: string;
  reason: string;
  userId?: string | null;
}) {
  const enrollment = await prisma.marketingEnrollment.findFirst({
    where: { id: input.enrollmentId, workspaceId: input.workspaceId },
    include: { campaign: { select: { name: true } } },
  });
  if (!enrollment) {
    throw new MarketingActionError("Enrollment not found", 404, "NOT_FOUND");
  }
  if (enrollment.status === "EXITED" || enrollment.status === "COMPLETED") {
    return enrollment;
  }
  const updated = await prisma.marketingEnrollment.update({
    where: { id: enrollment.id },
    data: {
      status: "EXITED",
      exitedAt: new Date(),
      exitReason: input.reason,
      nextRunAt: null,
    },
  });
  await recordMarketingHistory({
    workspaceId: input.workspaceId,
    campaignId: enrollment.campaignId,
    enrollmentId: enrollment.id,
    leadId: enrollment.leadId,
    kind: "exited",
    summary: `Lead exited ${enrollment.campaign.name}: ${input.reason}`,
  });
  await recordLeadActivityOnce({
    leadId: enrollment.leadId,
    userId: input.userId ?? null,
    type: "MARKETING_EXITED",
    body: `Exited ${enrollment.campaign.name}`,
    dedupeKey: `marketing-exit:${enrollment.id}`,
    meta: { campaignId: enrollment.campaignId, reason: input.reason },
  });
  return updated;
}

export async function pauseMarketingEnrollment(input: {
  workspaceId: string;
  enrollmentId: string;
  userId?: string | null;
}) {
  const enrollment = await prisma.marketingEnrollment.findFirst({
    where: { id: input.enrollmentId, workspaceId: input.workspaceId },
    include: { campaign: { select: { name: true } } },
  });
  if (!enrollment) {
    throw new MarketingActionError("Enrollment not found", 404, "NOT_FOUND");
  }
  if (enrollment.status !== "ACTIVE") return enrollment;
  const updated = await prisma.marketingEnrollment.update({
    where: { id: enrollment.id },
    data: { status: "PAUSED", pausedAt: new Date(), nextRunAt: null },
  });
  await recordMarketingHistory({
    workspaceId: input.workspaceId,
    campaignId: enrollment.campaignId,
    enrollmentId: enrollment.id,
    leadId: enrollment.leadId,
    kind: "campaign_paused",
    summary: `Paused ${enrollment.campaign.name} for this lead`,
  });
  return updated;
}

export async function resumeMarketingEnrollment(input: {
  workspaceId: string;
  enrollmentId: string;
  userId?: string | null;
}) {
  const enrollment = await prisma.marketingEnrollment.findFirst({
    where: { id: input.enrollmentId, workspaceId: input.workspaceId },
    include: {
      campaign: { include: { steps: { orderBy: { position: "asc" } } } },
    },
  });
  if (!enrollment) {
    throw new MarketingActionError("Enrollment not found", 404, "NOT_FOUND");
  }
  if (enrollment.status !== "PAUSED") return enrollment;
  const steps = enrollment.campaign.steps.filter(
    (step) => step.version === enrollment.campaignVersion,
  );
  const current = steps.find(
    (step) => step.position === enrollment.currentStepPosition,
  );
  const updated = await prisma.marketingEnrollment.update({
    where: { id: enrollment.id },
    data: {
      status: "ACTIVE",
      pausedAt: null,
      nextRunAt:
        enrollment.campaign.status === "ACTIVE"
          ? new Date(Date.now() + (current?.delayMinutes ?? 0) * 60_000)
          : null,
    },
  });
  await recordMarketingHistory({
    workspaceId: input.workspaceId,
    campaignId: enrollment.campaignId,
    enrollmentId: enrollment.id,
    leadId: enrollment.leadId,
    kind: "enrolled",
    summary: `Resumed ${enrollment.campaign.name} for this lead`,
  });
  return updated;
}

export async function listLeadMarketing(workspaceId: string, leadId: string) {
  const [lead, enrollments, history] = await Promise.all([
    prisma.lead.findFirst({
      where: { id: leadId, workspaceId },
      select: { status: true, intent: true, statusChangedAt: true },
    }),
    prisma.marketingEnrollment.findMany({
      where: { workspaceId, leadId },
      include: {
        campaign: {
          select: {
            id: true,
            name: true,
            status: true,
            channel: true,
            version: true,
            outreachClass: true,
            pipelineStage: true,
            steps: { orderBy: { position: "asc" } },
          },
        },
        deliveries: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            status: true,
            channel: true,
            skipReason: true,
            errorCode: true,
            sentAt: true,
            scheduledAt: true,
            providerId: true,
            step: { select: { position: true, subject: true, body: true, version: true } },
          },
        },
      },
      orderBy: { enrolledAt: "desc" },
    }),
    prisma.marketingHistoryEvent.findMany({
      where: { workspaceId, leadId },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  return {
    lead,
    enrollments: enrollments.map((enrollment) => {
      const steps = enrollment.campaign.steps.filter(
        (step) => step.version === enrollment.campaignVersion,
      );
      const current = steps.find(
        (step) => step.position === enrollment.currentStepPosition,
      );
      return {
        ...enrollment,
        campaign: { ...enrollment.campaign, steps },
        currentStep: current ?? null,
        nextStep: steps.find(
          (step) => step.position === enrollment.currentStepPosition + 1,
        ) ?? null,
      };
    }),
    history,
  };
}
