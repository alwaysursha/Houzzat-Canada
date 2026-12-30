-- Additive pipeline automation. Does not enroll historical leads,
-- activate tenant campaigns, or change existing CRM tables.

ALTER TYPE "MarketingStepChannel" ADD VALUE IF NOT EXISTS 'TASK';

CREATE TYPE "MarketingCampaignOrigin" AS ENUM ('PLATFORM_DEFAULT', 'TENANT_COPY', 'TENANT_CUSTOM');
CREATE TYPE "MarketingOutreachClass" AS ENUM ('INTRODUCTORY', 'FOLLOW_UP', 'NURTURE', 'SERVICE', 'RELATIONSHIP');
CREATE TYPE "MarketingTriggerKind" AS ENUM ('MANUAL', 'STAGE_ENTRY', 'EVENT');
CREATE TYPE "MarketingPlatformCampaignStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'RETIRED');
CREATE TYPE "MarketingPipelineAssignMode" AS ENUM ('NONE', 'PLATFORM', 'TENANT');

ALTER TABLE "MarketingWorkspaceControl"
  ADD COLUMN "quietHoursStart" INTEGER,
  ADD COLUMN "quietHoursEnd" INTEGER,
  ADD COLUMN "timeZone" TEXT NOT NULL DEFAULT 'America/Toronto',
  ADD COLUMN "maxPerLeadPerDay" INTEGER NOT NULL DEFAULT 3;

ALTER TABLE "MarketingCampaign"
  ADD COLUMN "origin" "MarketingCampaignOrigin" NOT NULL DEFAULT 'TENANT_CUSTOM',
  ADD COLUMN "libraryKey" TEXT,
  ADD COLUMN "platformCampaignId" TEXT,
  ADD COLUMN "customized" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "pipelineStage" "LeadStatus",
  ADD COLUMN "intent" "LeadIntent",
  ADD COLUMN "triggerKind" "MarketingTriggerKind" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "triggerEvent" TEXT,
  ADD COLUMN "outreachClass" "MarketingOutreachClass" NOT NULL DEFAULT 'NURTURE',
  ADD COLUMN "pauseOnReply" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "MarketingEnrollment"
  ADD COLUMN "campaignVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "enrollReason" TEXT,
  ADD COLUMN "pausedAt" TIMESTAMP(3);

ALTER TABLE "MarketingCampaignStep"
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

DROP INDEX "MarketingCampaignStep_campaignId_position_key";
CREATE UNIQUE INDEX "MarketingCampaignStep_campaignId_version_position_key" ON "MarketingCampaignStep"("campaignId", "version", "position");

CREATE INDEX "MarketingCampaign_workspaceId_libraryKey_idx" ON "MarketingCampaign"("workspaceId", "libraryKey");

CREATE TABLE "MarketingCampaignVersion" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "stepsJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingCampaignVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MarketingPlatformCampaign" (
    "id" TEXT NOT NULL,
    "libraryKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "MarketingPlatformCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "channel" "MarketingCampaignChannel" NOT NULL,
    "pipelineStage" "LeadStatus",
    "intent" "LeadIntent",
    "triggerKind" "MarketingTriggerKind" NOT NULL DEFAULT 'STAGE_ENTRY',
    "triggerEvent" TEXT,
    "triggerActive" BOOLEAN NOT NULL DEFAULT false,
    "outreachClass" "MarketingOutreachClass" NOT NULL,
    "pauseOnReply" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "publishedVersion" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MarketingPlatformCampaign_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MarketingPlatformCampaignStep" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "channel" "MarketingStepChannel" NOT NULL,
    "delayMinutes" INTEGER NOT NULL DEFAULT 0,
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "intent" "LeadIntent",
    CONSTRAINT "MarketingPlatformCampaignStep_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MarketingPlatformCampaignVersion" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingPlatformCampaignVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MarketingPipelineAssignment" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "stage" "LeadStatus" NOT NULL,
    "intentKey" TEXT NOT NULL DEFAULT 'ANY',
    "mode" "MarketingPipelineAssignMode" NOT NULL DEFAULT 'NONE',
    "libraryKey" TEXT,
    "campaignId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "enabledAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MarketingPipelineAssignment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MarketingPlatformAuditEvent" (
    "id" TEXT NOT NULL,
    "operatorId" TEXT,
    "kind" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingPlatformAuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MarketingCampaignVersion_campaignId_version_key" ON "MarketingCampaignVersion"("campaignId", "version");
CREATE UNIQUE INDEX "MarketingPlatformCampaign_libraryKey_key" ON "MarketingPlatformCampaign"("libraryKey");
CREATE UNIQUE INDEX "MarketingPlatformCampaignStep_campaignId_position_key" ON "MarketingPlatformCampaignStep"("campaignId", "position");
CREATE UNIQUE INDEX "MarketingPlatformCampaignVersion_campaignId_version_key" ON "MarketingPlatformCampaignVersion"("campaignId", "version");
CREATE UNIQUE INDEX "MarketingPipelineAssignment_workspaceId_stage_intentKey_key" ON "MarketingPipelineAssignment"("workspaceId", "stage", "intentKey");
CREATE INDEX "MarketingPlatformAuditEvent_createdAt_idx" ON "MarketingPlatformAuditEvent"("createdAt");

ALTER TABLE "MarketingCampaign" ADD CONSTRAINT "MarketingCampaign_platformCampaignId_fkey" FOREIGN KEY ("platformCampaignId") REFERENCES "MarketingPlatformCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MarketingCampaignVersion" ADD CONSTRAINT "MarketingCampaignVersion_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingPlatformCampaignStep" ADD CONSTRAINT "MarketingPlatformCampaignStep_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingPlatformCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingPlatformCampaignVersion" ADD CONSTRAINT "MarketingPlatformCampaignVersion_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingPlatformCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingPipelineAssignment" ADD CONSTRAINT "MarketingPipelineAssignment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingPipelineAssignment" ADD CONSTRAINT "MarketingPipelineAssignment_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;
