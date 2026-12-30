import { prisma } from "@/lib/prisma";
import { canAccessLead, type AgentOrgContext } from "@/lib/agent";
import { MarketingActionError } from "@/lib/marketing/campaigns";
import { recordMarketingHistory } from "@/lib/marketing/history";
import { recordLeadActivityOnce } from "@/lib/crm/record-lead-activity";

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
    },
  });
  if (!lead || !canAccessLead(input.ctx, lead)) {
    throw new MarketingActionError("Lead not found", 404, "LEAD_NOT_FOUND");
  }
  if (lead.status === "UNSUBSCRIBED") {
    throw new MarketingActionError("Unsubscribed leads cannot be enrolled", 409, "UNSUBSCRIBED");
  }
  const existing = await prisma.marketingEnrollment.findUnique({
    where: {
      campaignId_leadId: { campaignId: campaign.id, leadId: lead.id },
    },
  });
  if (existing && existing.status === "ACTIVE") {
    return existing;
  }
  const firstDelay = campaign.steps[0]?.delayMinutes ?? 0;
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

export async function listLeadMarketing(workspaceId: string, leadId: string) {
  const [enrollments, history] = await Promise.all([
    prisma.marketingEnrollment.findMany({
      where: { workspaceId, leadId },
      include: {
        campaign: { select: { id: true, name: true, status: true, channel: true } },
      },
      orderBy: { enrolledAt: "desc" },
    }),
    prisma.marketingHistoryEvent.findMany({
      where: { workspaceId, leadId },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  return { enrollments, history };
}
