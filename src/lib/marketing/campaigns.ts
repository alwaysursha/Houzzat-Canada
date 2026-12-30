import type {
  MarketingCampaignChannel,
  MarketingCampaignStatus,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { recordMarketingHistory } from "@/lib/marketing/history";
import {
  MARKETING_CAMPAIGN_CHANNELS,
  validateCampaignSteps,
  type MarketingStepInput,
} from "@/lib/marketing/types";
import { resolveCampaignOutreachClass } from "@/lib/marketing/policy";

export class MarketingActionError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "MarketingActionError";
    this.status = status;
    this.code = code;
  }
}

export function parseCampaignChannel(
  value: unknown,
): MarketingCampaignChannel {
  if (
    typeof value === "string" &&
    (MARKETING_CAMPAIGN_CHANNELS as readonly string[]).includes(value)
  ) {
    return value as MarketingCampaignChannel;
  }
  throw new MarketingActionError("Invalid campaign channel", 400, "INVALID_CHANNEL");
}

function parseSteps(value: unknown): MarketingStepInput[] {
  if (!Array.isArray(value)) {
    throw new MarketingActionError("Steps are required", 400, "INVALID_STEPS");
  }
  return value.map((raw) => {
    const row = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const channel =
      row.channel === "SMS"
        ? "SMS"
        : row.channel === "EMAIL"
          ? "EMAIL"
          : row.channel === "TASK"
            ? "TASK"
            : null;
    if (!channel) {
      throw new MarketingActionError("Invalid step channel", 400, "INVALID_STEPS");
    }
    return {
      channel,
      delayMinutes: Number(row.delayMinutes ?? 0),
      subject: typeof row.subject === "string" ? row.subject : null,
      body: typeof row.body === "string" ? row.body : "",
    };
  });
}

const campaignInclude = {
  steps: { orderBy: { position: "asc" as const } },
  _count: { select: { enrollments: true } },
};

function withCurrentSteps<
  T extends { version: number; steps: Array<{ version: number }> },
>(campaign: T): T {
  return {
    ...campaign,
    steps: campaign.steps.filter((step) => step.version === campaign.version),
  };
}

async function snapshotCampaignVersion(campaign: {
  id: string;
  version: number;
  steps: unknown;
}) {
  await prisma.marketingCampaignVersion.upsert({
    where: {
      campaignId_version: { campaignId: campaign.id, version: campaign.version },
    },
    create: {
      campaignId: campaign.id,
      version: campaign.version,
      stepsJson: campaign.steps as Prisma.InputJsonValue,
    },
    update: {
      stepsJson: campaign.steps as Prisma.InputJsonValue,
    },
  });
}

export async function listMarketingCampaigns(workspaceId: string) {
  const campaigns = await prisma.marketingCampaign.findMany({
    where: { workspaceId },
    include: campaignInclude,
    orderBy: { updatedAt: "desc" },
  });
  return campaigns.map(withCurrentSteps);
}

export async function getMarketingCampaign(workspaceId: string, campaignId: string) {
  const campaign = await prisma.marketingCampaign.findFirst({
    where: { id: campaignId, workspaceId },
    include: {
      ...campaignInclude,
      enrollments: {
        orderBy: { enrolledAt: "desc" },
        take: 50,
        include: {
          lead: {
            select: {
              id: true,
              prospectName: true,
              customer: { select: { name: true, email: true } },
            },
          },
        },
      },
    },
  });
  if (!campaign) {
    throw new MarketingActionError("Campaign not found", 404, "NOT_FOUND");
  }
  return withCurrentSteps(campaign);
}

export async function createMarketingCampaign(input: {
  workspaceId: string;
  userId: string;
  name: string;
  channel: MarketingCampaignChannel;
  steps: unknown;
}) {
  const name = input.name.trim();
  if (!name) {
    throw new MarketingActionError("Campaign name is required", 400, "INVALID_NAME");
  }
  const steps = parseSteps(input.steps);
  const invalid = validateCampaignSteps(input.channel, steps);
  if (invalid) {
    throw new MarketingActionError(invalid, 400, "INVALID_STEPS");
  }
  const campaign = await prisma.marketingCampaign.create({
    data: {
      workspaceId: input.workspaceId,
      name,
      channel: input.channel,
      status: "DRAFT",
      outreachClass: resolveCampaignOutreachClass({
        pipelineStage: null,
      }),
      createdByUserId: input.userId,
      steps: {
        create: steps.map((step, position) => ({
          version: 1,
          position,
          channel: step.channel,
          delayMinutes: step.delayMinutes,
          subject: step.channel === "SMS" ? null : step.subject?.trim() || null,
          body: step.body.trim(),
        })),
      },
    },
    include: campaignInclude,
  });
  await snapshotCampaignVersion(campaign);
  await recordMarketingHistory({
    workspaceId: input.workspaceId,
    campaignId: campaign.id,
    kind: "campaign_created",
    summary: `Campaign created: ${campaign.name}`,
  });
  return withCurrentSteps(campaign);
}

export async function updateMarketingCampaign(input: {
  workspaceId: string;
  campaignId: string;
  name?: string;
  steps?: unknown;
}) {
  const campaign = await getMarketingCampaign(input.workspaceId, input.campaignId);
  if (campaign.status === "ARCHIVED") {
    throw new MarketingActionError("Archived campaigns cannot be edited", 409, "ARCHIVED");
  }
  if (campaign.status === "ACTIVE") {
    throw new MarketingActionError(
      "Pause the campaign before editing steps",
      409,
      "ACTIVE",
    );
  }
  const name = input.name?.trim() || campaign.name;
  if (input.steps !== undefined) {
    const steps = parseSteps(input.steps);
    const invalid = validateCampaignSteps(campaign.channel, steps);
    if (invalid) {
      throw new MarketingActionError(invalid, 400, "INVALID_STEPS");
    }
    const nextVersion = campaign.version + 1;
    await prisma.marketingCampaign.update({
      where: { id: campaign.id },
      data: {
        name,
        version: nextVersion,
        customized: true,
        steps: {
          create: steps.map((step, position) => ({
            version: nextVersion,
            position,
            channel: step.channel,
            delayMinutes: step.delayMinutes,
            subject:
              step.channel === "SMS" ? null : step.subject?.trim() || null,
            body: step.body.trim(),
          })),
        },
      },
    });
    const updated = await prisma.marketingCampaign.findFirst({
      where: { id: campaign.id },
      include: campaignInclude,
    });
    if (updated) await snapshotCampaignVersion(withCurrentSteps(updated));
  } else {
    await prisma.marketingCampaign.update({
      where: { id: campaign.id },
      data: { name, customized: true },
    });
  }
  return getMarketingCampaign(input.workspaceId, input.campaignId);
}

export async function setMarketingCampaignStatus(input: {
  workspaceId: string;
  campaignId: string;
  status: Extract<MarketingCampaignStatus, "ACTIVE" | "PAUSED" | "ARCHIVED">;
}) {
  const campaign = await getMarketingCampaign(input.workspaceId, input.campaignId);
  if (campaign.status === "ARCHIVED") {
    throw new MarketingActionError("Campaign is archived", 409, "ARCHIVED");
  }
  if (input.status === "ACTIVE") {
    if (campaign.steps.length === 0) {
      throw new MarketingActionError("Add steps before activating", 400, "NO_STEPS");
    }
    const now = new Date();
    await prisma.marketingCampaign.update({
      where: { id: campaign.id },
      data: { status: "ACTIVE", activatedAt: campaign.activatedAt ?? now, pausedAt: null },
    });
    const firstDelay = campaign.steps[0]?.delayMinutes ?? 0;
    await prisma.marketingEnrollment.updateMany({
      where: {
        campaignId: campaign.id,
        workspaceId: input.workspaceId,
        status: "ACTIVE",
        nextRunAt: null,
      },
      data: { nextRunAt: new Date(now.getTime() + firstDelay * 60_000) },
    });
    await recordMarketingHistory({
      workspaceId: input.workspaceId,
      campaignId: campaign.id,
      kind: "campaign_activated",
      summary: `Campaign activated: ${campaign.name}`,
    });
  } else if (input.status === "PAUSED") {
    await prisma.marketingCampaign.update({
      where: { id: campaign.id },
      data: { status: "PAUSED", pausedAt: new Date() },
    });
    await recordMarketingHistory({
      workspaceId: input.workspaceId,
      campaignId: campaign.id,
      kind: "campaign_paused",
      summary: `Campaign paused: ${campaign.name}`,
    });
  } else {
    await prisma.marketingCampaign.update({
      where: { id: campaign.id },
      data: { status: "ARCHIVED", archivedAt: new Date() },
    });
    await prisma.marketingEnrollment.updateMany({
      where: {
        campaignId: campaign.id,
        workspaceId: input.workspaceId,
        status: { in: ["ACTIVE", "PAUSED"] },
      },
      data: {
        status: "EXITED",
        exitedAt: new Date(),
        exitReason: "campaign_archived",
        nextRunAt: null,
      },
    });
    await recordMarketingHistory({
      workspaceId: input.workspaceId,
      campaignId: campaign.id,
      kind: "campaign_archived",
      summary: `Campaign archived: ${campaign.name}`,
    });
  }
  return getMarketingCampaign(input.workspaceId, input.campaignId);
}
