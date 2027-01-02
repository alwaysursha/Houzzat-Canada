import type { LeadIntent, LeadStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { adoptPlatformCampaign } from "@/lib/marketing/library";
import { recordMarketingHistory } from "@/lib/marketing/history";
import {
  campaignEligibleForStage,
  eventTriggerMayFire,
  libraryCampaignDefault,
  outreachMustStop,
  pipelineIntentKey,
  resolveCampaignOutreachClass,
} from "@/lib/marketing/policy";
import { MarketingActionError } from "@/lib/marketing/campaigns";
import { userIsTechnicalStaff } from "@/lib/technical-support/credentials";

async function cancelPendingDeliveries(enrollmentId: string) {
  await prisma.marketingDelivery.updateMany({
    where: {
      enrollmentId,
      status: { in: ["PENDING", "FAILED"] },
    },
    data: { status: "SKIPPED", skipReason: "pipeline_exit" },
  });
}

export async function exitLeadOutreachEnrollments(input: {
  workspaceId: string;
  leadId: string;
  reason: string;
  outreachOnly?: boolean;
}) {
  const enrollments = await prisma.marketingEnrollment.findMany({
    where: {
      workspaceId: input.workspaceId,
      leadId: input.leadId,
      status: { in: ["ACTIVE", "PAUSED"] },
    },
    include: { campaign: true },
  });
  for (const enrollment of enrollments) {
    if (
      input.outreachOnly &&
      !outreachMustStop({
        leadStatus: "CONTACTED",
        libraryKey: enrollment.campaign.libraryKey,
        pipelineStage: enrollment.campaign.pipelineStage,
        triggerKind: enrollment.campaign.triggerKind,
        triggerEvent: enrollment.campaign.triggerEvent,
      })
    ) {
      continue;
    }
    await cancelPendingDeliveries(enrollment.id);
    await prisma.marketingEnrollment.update({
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
      leadId: input.leadId,
      kind: "exited",
      summary: `Lead exited ${enrollment.campaign.name}: ${input.reason}`,
    });
  }
}

async function resolveAssignmentCampaign(input: {
  workspaceId: string;
  assignment: {
    mode: string;
    libraryKey: string | null;
    campaignId: string | null;
  };
}) {
  if (input.assignment.mode === "TENANT" && input.assignment.campaignId) {
    return prisma.marketingCampaign.findFirst({
      where: {
        id: input.assignment.campaignId,
        workspaceId: input.workspaceId,
        status: "ACTIVE",
      },
      include: { steps: { orderBy: { position: "asc" } } },
    });
  }
  if (input.assignment.mode === "PLATFORM" && input.assignment.libraryKey) {
    const adopted = await adoptPlatformCampaign({
      workspaceId: input.workspaceId,
      libraryKey: input.assignment.libraryKey,
    });
    if (adopted.status !== "ACTIVE") return null;
    return prisma.marketingCampaign.findFirst({
      where: { id: adopted.id, workspaceId: input.workspaceId },
      include: { steps: { orderBy: { position: "asc" } } },
    });
  }
  return null;
}

export async function enrollLeadForCurrentStage(input: {
  workspaceId: string;
  leadId: string;
  reason: string;
}) {
  const lead = await prisma.lead.findFirst({
    where: { id: input.leadId, workspaceId: input.workspaceId },
    select: {
      id: true,
      status: true,
      intent: true,
      source: true,
      createdAt: true,
      statusChangedAt: true,
      customerId: true,
    },
  });
  if (!lead || lead.status === "UNSUBSCRIBED") return null;
  if (lead.customerId && (await userIsTechnicalStaff(lead.customerId))) {
    return null;
  }
  const intentKey = pipelineIntentKey(lead.intent);
  const assignment =
    (await prisma.marketingPipelineAssignment.findUnique({
      where: {
        workspaceId_stage_intentKey: {
          workspaceId: input.workspaceId,
          stage: lead.status,
          intentKey,
        },
      },
    })) ??
    (await prisma.marketingPipelineAssignment.findUnique({
      where: {
        workspaceId_stage_intentKey: {
          workspaceId: input.workspaceId,
          stage: lead.status,
          intentKey: "ANY",
        },
      },
    }));
  if (!assignment?.enabled || !assignment.enabledAt) return null;
  const enteredAt = lead.statusChangedAt ?? lead.createdAt;
  if (enteredAt < assignment.enabledAt && lead.createdAt < assignment.enabledAt) {
    return null;
  }
  const campaign = await resolveAssignmentCampaign({
    workspaceId: input.workspaceId,
    assignment,
  });
  if (!campaign) return null;
  const currentSteps = campaign.steps.filter(
    (step) => step.version === campaign.version,
  );
  if (currentSteps.length === 0) return null;
  if (campaign.intent && lead.intent && campaign.intent !== lead.intent) {
    return null;
  }
  if (
    !campaignEligibleForStage(campaign, lead.status) ||
    !eventTriggerMayFire(campaign, lead.source)
  ) {
    return null;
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
    return null;
  }
  const resolvedClass = resolveCampaignOutreachClass(campaign);
  if (
    resolvedClass === "INTRODUCTORY" ||
    resolvedClass === "FOLLOW_UP" ||
    resolvedClass === "NURTURE"
  ) {
    const active = await prisma.marketingEnrollment.findMany({
      where: {
        workspaceId: input.workspaceId,
        leadId: lead.id,
        status: { in: ["ACTIVE", "PAUSED"] },
      },
      include: { campaign: true },
    });
    const conflict = active.some((enrollment) => {
      const outreachClass = resolveCampaignOutreachClass(enrollment.campaign);
      return (
        outreachClass === "INTRODUCTORY" ||
        outreachClass === "FOLLOW_UP" ||
        outreachClass === "NURTURE"
      );
    });
    if (conflict) return null;
  }
  const existing = await prisma.marketingEnrollment.findUnique({
    where: {
      campaignId_leadId: { campaignId: campaign.id, leadId: lead.id },
    },
  });
  if (existing) return existing;
  const firstDelay = currentSteps[0]?.delayMinutes ?? 0;
  const enrollment = await prisma.marketingEnrollment.create({
    data: {
      workspaceId: input.workspaceId,
      campaignId: campaign.id,
      leadId: lead.id,
      status: "ACTIVE",
      campaignVersion: campaign.version,
      enrollReason: input.reason,
      nextRunAt: new Date(Date.now() + firstDelay * 60_000),
    },
  });
  await recordMarketingHistory({
    workspaceId: input.workspaceId,
    campaignId: campaign.id,
    enrollmentId: enrollment.id,
    leadId: lead.id,
    kind: "enrolled",
    summary: `Lead enrolled in ${campaign.name} (${input.reason})`,
  });
  return enrollment;
}

export async function applyPipelineAutomationOnStatusChange(input: {
  workspaceId: string | null | undefined;
  leadId: string;
  previousStatus: LeadStatus;
  nextStatus: LeadStatus;
}) {
  const workspaceId = input.workspaceId?.trim();
  if (!workspaceId || input.previousStatus === input.nextStatus) return;
  await recordMarketingHistory({
    workspaceId,
    leadId: input.leadId,
    kind: "exited",
    summary: `Pipeline ${input.previousStatus} → ${input.nextStatus}`,
  });
  if (input.nextStatus === "UNSUBSCRIBED") {
    await exitLeadOutreachEnrollments({
      workspaceId,
      leadId: input.leadId,
      reason: "unsubscribed",
    });
    return;
  }
  const leaving = await prisma.marketingEnrollment.findMany({
    where: {
      workspaceId,
      leadId: input.leadId,
      status: { in: ["ACTIVE", "PAUSED"] },
      campaign: { pipelineStage: input.previousStatus },
    },
    select: { id: true },
  });
  for (const enrollment of leaving) {
    await prisma.marketingDelivery.updateMany({
      where: {
        enrollmentId: enrollment.id,
        status: { in: ["PENDING", "FAILED"] },
      },
      data: { status: "SKIPPED", skipReason: "left_stage" },
    });
    await prisma.marketingEnrollment.update({
      where: { id: enrollment.id },
      data: {
        status: "EXITED",
        exitedAt: new Date(),
        exitReason: `left_${input.previousStatus.toLowerCase()}`,
        nextRunAt: null,
      },
    });
  }
  if (
    input.nextStatus === "CONTACTED" ||
    outreachMustStop({
      leadStatus: input.nextStatus,
      outreachClass: "INTRODUCTORY",
    })
  ) {
    await exitLeadOutreachEnrollments({
      workspaceId,
      leadId: input.leadId,
      reason: "contacted_policy",
      outreachOnly: true,
    });
  }
  await enrollLeadForCurrentStage({
    workspaceId,
    leadId: input.leadId,
    reason: `stage_${input.nextStatus.toLowerCase()}`,
  });
}

export async function sweepPipelineEnrollments() {
  const assignments = await prisma.marketingPipelineAssignment.findMany({
    where: { enabled: true, enabledAt: { not: null } },
  });
  let enrolled = 0;
  for (const assignment of assignments) {
    const enabledAt = assignment.enabledAt;
    if (!enabledAt) continue;
    const leads = await prisma.lead.findMany({
      where: {
        workspaceId: assignment.workspaceId,
        status: assignment.stage,
        OR: [
          { createdAt: { gte: enabledAt } },
          { statusChangedAt: { gte: enabledAt } },
        ],
        ...(assignment.intentKey === "BUYER" || assignment.intentKey === "SELLER"
          ? { intent: assignment.intentKey as LeadIntent }
          : {}),
      },
      select: { id: true },
      take: 25,
    });
    for (const lead of leads) {
      const created = await enrollLeadForCurrentStage({
        workspaceId: assignment.workspaceId,
        leadId: lead.id,
        reason: "pipeline_sweep",
      });
      if (created) enrolled += 1;
    }
  }
  return enrolled;
}

export async function listPipelineAssignments(workspaceId: string) {
  return prisma.marketingPipelineAssignment.findMany({
    where: { workspaceId },
    include: {
      campaign: { select: { id: true, name: true, status: true, origin: true } },
    },
    orderBy: { stage: "asc" },
  });
}

export async function savePipelineAssignment(input: {
  workspaceId: string;
  stage: LeadStatus;
  intentKey?: string;
  mode: "NONE" | "PLATFORM" | "TENANT";
  libraryKey?: string | null;
  campaignId?: string | null;
  enabled: boolean;
}) {
  if (input.mode === "PLATFORM" && !input.libraryKey) {
    throw new MarketingActionError("libraryKey is required", 400, "INVALID_BODY");
  }
  if (input.mode === "TENANT" && !input.campaignId) {
    throw new MarketingActionError("campaignId is required", 400, "INVALID_BODY");
  }
  if (input.mode !== "NONE" && input.stage === "UNSUBSCRIBED") {
    throw new MarketingActionError(
      "Unsubscribed leads cannot receive marketing automation",
      409,
      "UNSUBSCRIBED",
    );
  }
  if (input.mode === "PLATFORM" && input.libraryKey) {
    const library = libraryCampaignDefault(input.libraryKey);
    if (!library) {
      throw new MarketingActionError("Library campaign not found", 404, "NOT_FOUND");
    }
    if (!campaignEligibleForStage(library, input.stage)) {
      throw new MarketingActionError(
        "This campaign is not eligible for the selected pipeline stage",
        409,
        "PIPELINE_INELIGIBLE",
      );
    }
  }
  if (input.campaignId) {
    const campaign = await prisma.marketingCampaign.findFirst({
      where: { id: input.campaignId, workspaceId: input.workspaceId },
    });
    if (!campaign) {
      throw new MarketingActionError("Campaign not found", 404, "NOT_FOUND");
    }
    if (
      input.mode === "TENANT" &&
      !campaignEligibleForStage(campaign, input.stage)
    ) {
      throw new MarketingActionError(
        "This campaign is not eligible for the selected pipeline stage",
        409,
        "PIPELINE_INELIGIBLE",
      );
    }
  }
  const intentKey = input.intentKey?.trim() || "ANY";
  const enabled = input.mode !== "NONE" && input.enabled;
  const existing = await prisma.marketingPipelineAssignment.findUnique({
    where: {
      workspaceId_stage_intentKey: {
        workspaceId: input.workspaceId,
        stage: input.stage,
        intentKey,
      },
    },
  });
  const enabledAt = enabled
    ? existing?.enabled && existing.enabledAt
      ? existing.enabledAt
      : new Date()
    : null;
  return prisma.marketingPipelineAssignment.upsert({
    where: {
      workspaceId_stage_intentKey: {
        workspaceId: input.workspaceId,
        stage: input.stage,
        intentKey,
      },
    },
    create: {
      workspaceId: input.workspaceId,
      stage: input.stage,
      intentKey,
      mode: input.mode,
      libraryKey: input.libraryKey ?? null,
      campaignId: input.campaignId ?? null,
      enabled,
      enabledAt,
    },
    update: {
      mode: input.mode,
      libraryKey: input.libraryKey ?? null,
      campaignId: input.campaignId ?? null,
      enabled,
      enabledAt,
    },
  });
}
