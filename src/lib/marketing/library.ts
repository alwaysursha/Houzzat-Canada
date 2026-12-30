import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PLATFORM_LIBRARY_DEFAULTS } from "@/lib/marketing/library-defaults";
import { MarketingActionError } from "@/lib/marketing/campaigns";
import {
  isVerifiedMarketingEvent,
  libraryCampaignDefault,
  resolveCampaignOutreachClass,
} from "@/lib/marketing/policy";

export async function ensurePlatformMarketingLibrary() {
  for (const item of PLATFORM_LIBRARY_DEFAULTS) {
    const existing = await prisma.marketingPlatformCampaign.findUnique({
      where: { libraryKey: item.libraryKey },
      select: { id: true },
    });
    if (existing) continue;
    const created = await prisma.marketingPlatformCampaign.create({
      data: {
        libraryKey: item.libraryKey,
        name: item.name,
        description: item.description,
        status: "PUBLISHED",
        channel: item.channel,
        pipelineStage: item.pipelineStage,
        intent: item.intent,
        triggerKind: item.triggerKind,
        triggerEvent: item.triggerEvent,
        triggerActive: item.triggerActive,
        outreachClass: item.outreachClass,
        pauseOnReply: item.pauseOnReply,
        version: 1,
        publishedVersion: 1,
        steps: {
          create: item.steps.map((step, position) => ({
            position,
            channel: step.channel,
            delayMinutes: step.delayMinutes,
            subject: step.subject ?? null,
            body: step.body,
            intent: step.intent ?? null,
          })),
        },
      },
      include: { steps: { orderBy: { position: "asc" } } },
    });
    await prisma.marketingPlatformCampaignVersion.create({
      data: {
        campaignId: created.id,
        version: 1,
        snapshot: created as unknown as Prisma.InputJsonValue,
      },
    });
  }
}

export async function listPlatformMarketingLibrary() {
  await ensurePlatformMarketingLibrary();
  return prisma.marketingPlatformCampaign.findMany({
    include: { steps: { orderBy: { position: "asc" } } },
    orderBy: { name: "asc" },
  });
}

export async function adoptPlatformCampaign(input: {
  workspaceId: string;
  libraryKey: string;
  userId?: string | null;
  customize?: boolean;
}) {
  await ensurePlatformMarketingLibrary();
  const platform = await prisma.marketingPlatformCampaign.findUnique({
    where: { libraryKey: input.libraryKey },
    include: { steps: { orderBy: { position: "asc" } } },
  });
  if (!platform || platform.status !== "PUBLISHED") {
    throw new MarketingActionError("Library campaign not found", 404, "NOT_FOUND");
  }
  const existing = await prisma.marketingCampaign.findFirst({
    where: {
      workspaceId: input.workspaceId,
      libraryKey: platform.libraryKey,
      origin: "TENANT_COPY",
      status: { not: "ARCHIVED" },
    },
    include: { steps: { orderBy: { position: "asc" } } },
  });
  if (existing) return existing;
  const created = await prisma.marketingCampaign.create({
    data: {
      workspaceId: input.workspaceId,
      name: platform.name,
      status: "DRAFT",
      channel: platform.channel,
      origin: "TENANT_COPY",
      libraryKey: platform.libraryKey,
      platformCampaignId: platform.id,
      customized: Boolean(input.customize),
      version: platform.publishedVersion ?? platform.version,
      pipelineStage: platform.pipelineStage,
      intent: platform.intent,
      triggerKind: platform.triggerKind,
      triggerEvent: platform.triggerEvent,
      outreachClass: resolveCampaignOutreachClass({
        libraryKey: platform.libraryKey,
        pipelineStage: platform.pipelineStage,
      }),
      pauseOnReply: platform.pauseOnReply,
      createdByUserId: input.userId ?? null,
      steps: {
        create: platform.steps.map((step) => ({
          version: 1,
          position: step.position,
          channel: step.channel,
          delayMinutes: step.delayMinutes,
          subject: step.subject,
          body: step.body,
        })),
      },
    },
    include: { steps: { orderBy: { position: "asc" } } },
  });
  await prisma.marketingCampaignVersion.create({
    data: {
      campaignId: created.id,
      version: created.version,
      stepsJson: created.steps as unknown as Prisma.InputJsonValue,
    },
  });
  return created;
}

export async function recordPlatformMarketingAudit(input: {
  operatorId?: string | null;
  kind: string;
  summary: string;
}) {
  await prisma.marketingPlatformAuditEvent.create({
    data: {
      operatorId: input.operatorId ?? null,
      kind: input.kind,
      summary: input.summary,
    },
  });
}

export async function setPlatformCampaignStatus(input: {
  libraryKey: string;
  status: "DRAFT" | "PUBLISHED" | "RETIRED";
  operatorId?: string | null;
}) {
  const campaign = await prisma.marketingPlatformCampaign.findUnique({
    where: { libraryKey: input.libraryKey },
    include: { steps: { orderBy: { position: "asc" } } },
  });
  if (!campaign) {
    throw new MarketingActionError("Library campaign not found", 404, "NOT_FOUND");
  }
  const updated = await prisma.marketingPlatformCampaign.update({
    where: { id: campaign.id },
    data: {
      status: input.status,
      version: input.status === "PUBLISHED" ? Math.max(campaign.version, 1) : campaign.version,
      publishedVersion:
        input.status === "PUBLISHED" ? campaign.version : campaign.publishedVersion,
    },
    include: { steps: { orderBy: { position: "asc" } } },
  });
  if (input.status === "PUBLISHED") {
    await prisma.marketingPlatformCampaignVersion.upsert({
      where: {
        campaignId_version: { campaignId: campaign.id, version: updated.version },
      },
      create: {
        campaignId: campaign.id,
        version: updated.version,
        snapshot: updated as unknown as Prisma.InputJsonValue,
      },
      update: { snapshot: updated as unknown as Prisma.InputJsonValue },
    });
  }
  await recordPlatformMarketingAudit({
    operatorId: input.operatorId,
    kind: `library_${input.status.toLowerCase()}`,
    summary: `${campaign.name} set to ${input.status}`,
  });
  return updated;
}

export async function updatePlatformCampaign(input: {
  libraryKey: string;
  name?: string;
  description?: string;
  triggerActive?: boolean;
  operatorId?: string | null;
}) {
  const campaign = await prisma.marketingPlatformCampaign.findUnique({
    where: { libraryKey: input.libraryKey },
  });
  if (!campaign) {
    throw new MarketingActionError("Library campaign not found", 404, "NOT_FOUND");
  }
  if (input.triggerActive === true) {
    const library = libraryCampaignDefault(campaign.libraryKey);
    const verified =
      campaign.triggerKind !== "EVENT" ||
      (isVerifiedMarketingEvent(campaign.triggerEvent) &&
        Boolean(library?.triggerActive));
    if (!verified) {
      throw new MarketingActionError(
        "This event trigger stays inactive until a verified date or event exists",
        409,
        "TRIGGER_INACTIVE",
      );
    }
  }
  const updated = await prisma.marketingPlatformCampaign.update({
    where: { id: campaign.id },
    data: {
      name: input.name?.trim() || campaign.name,
      description: input.description?.trim() || campaign.description,
      triggerActive:
        typeof input.triggerActive === "boolean"
          ? input.triggerActive
          : campaign.triggerActive,
      version: campaign.version + 1,
      status: campaign.status === "PUBLISHED" ? "DRAFT" : campaign.status,
    },
    include: { steps: { orderBy: { position: "asc" } } },
  });
  await recordPlatformMarketingAudit({
    operatorId: input.operatorId,
    kind: "library_updated",
    summary: `Updated ${updated.name} to draft version ${updated.version}`,
  });
  return updated;
}

export async function duplicateWorkspaceCampaign(input: {
  workspaceId: string;
  campaignId: string;
  userId: string;
}) {
  const source = await prisma.marketingCampaign.findFirst({
    where: { id: input.campaignId, workspaceId: input.workspaceId },
    include: { steps: { orderBy: { position: "asc" } } },
  });
  if (!source) {
    throw new MarketingActionError("Campaign not found", 404, "NOT_FOUND");
  }
  return prisma.marketingCampaign.create({
    data: {
      workspaceId: input.workspaceId,
      name: `${source.name} copy`,
      status: "DRAFT",
      channel: source.channel,
      origin: "TENANT_CUSTOM",
      customized: true,
      version: 1,
      pipelineStage: source.pipelineStage,
      intent: source.intent,
      triggerKind: "MANUAL",
      outreachClass: resolveCampaignOutreachClass({
        pipelineStage: source.pipelineStage,
      }),
      pauseOnReply: source.pauseOnReply,
      createdByUserId: input.userId,
      steps: {
        create: source.steps
          .filter((step) => step.version === source.version)
          .map((step) => ({
          version: 1,
          position: step.position,
          channel: step.channel,
          delayMinutes: step.delayMinutes,
          subject: step.subject,
          body: step.body,
        })),
      },
    },
    include: { steps: { orderBy: { position: "asc" } } },
  });
}
