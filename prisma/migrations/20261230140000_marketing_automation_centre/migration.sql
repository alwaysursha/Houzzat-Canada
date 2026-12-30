-- Additive Marketing & Automation Centre. No lead enrollment backfill,
-- no campaign activation, and no changes to existing CRM tables.

CREATE TYPE "MarketingCampaignStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED');
CREATE TYPE "MarketingCampaignChannel" AS ENUM ('EMAIL', 'SMS', 'COMBINED');
CREATE TYPE "MarketingStepChannel" AS ENUM ('EMAIL', 'SMS');
CREATE TYPE "MarketingEnrollmentStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'EXITED', 'PAUSED');
CREATE TYPE "MarketingDeliveryStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'SKIPPED', 'FAILED');

CREATE TABLE "MarketingGlobalControl" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "pausedAt" TIMESTAMP(3),
    "pausedByOperatorId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MarketingGlobalControl_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MarketingWorkspaceControl" (
    "workspaceId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "pausedAt" TIMESTAMP(3),
    "pausedByOperatorId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MarketingWorkspaceControl_pkey" PRIMARY KEY ("workspaceId")
);

CREATE TABLE "MarketingCampaign" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "MarketingCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "channel" "MarketingCampaignChannel" NOT NULL,
    "createdByUserId" TEXT,
    "activatedAt" TIMESTAMP(3),
    "pausedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MarketingCampaign_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MarketingCampaignStep" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "channel" "MarketingStepChannel" NOT NULL,
    "delayMinutes" INTEGER NOT NULL DEFAULT 0,
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MarketingCampaignStep_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MarketingEnrollment" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "status" "MarketingEnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "currentStepPosition" INTEGER NOT NULL DEFAULT 0,
    "nextRunAt" TIMESTAMP(3),
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enrolledByUserId" TEXT,
    "exitedAt" TIMESTAMP(3),
    "exitReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MarketingEnrollment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MarketingDelivery" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "channel" "MarketingStepChannel" NOT NULL,
    "status" "MarketingDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" TEXT NOT NULL,
    "providerId" TEXT,
    "skipReason" TEXT,
    "errorCode" TEXT,
    "scheduledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MarketingDelivery_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "MarketingHistoryEvent" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "campaignId" TEXT,
    "enrollmentId" TEXT,
    "deliveryId" TEXT,
    "leadId" TEXT,
    "kind" TEXT NOT NULL,
    "channel" "MarketingStepChannel",
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingHistoryEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MarketingCampaign_workspaceId_status_idx" ON "MarketingCampaign"("workspaceId", "status");
CREATE UNIQUE INDEX "MarketingCampaignStep_campaignId_position_key" ON "MarketingCampaignStep"("campaignId", "position");
CREATE UNIQUE INDEX "MarketingEnrollment_campaignId_leadId_key" ON "MarketingEnrollment"("campaignId", "leadId");
CREATE INDEX "MarketingEnrollment_workspaceId_status_nextRunAt_idx" ON "MarketingEnrollment"("workspaceId", "status", "nextRunAt");
CREATE INDEX "MarketingEnrollment_leadId_status_idx" ON "MarketingEnrollment"("leadId", "status");
CREATE UNIQUE INDEX "MarketingDelivery_idempotencyKey_key" ON "MarketingDelivery"("idempotencyKey");
CREATE INDEX "MarketingDelivery_workspaceId_status_scheduledAt_idx" ON "MarketingDelivery"("workspaceId", "status", "scheduledAt");
CREATE INDEX "MarketingDelivery_enrollmentId_status_idx" ON "MarketingDelivery"("enrollmentId", "status");
CREATE INDEX "MarketingHistoryEvent_workspaceId_createdAt_idx" ON "MarketingHistoryEvent"("workspaceId", "createdAt");
CREATE INDEX "MarketingHistoryEvent_leadId_createdAt_idx" ON "MarketingHistoryEvent"("leadId", "createdAt");
CREATE INDEX "MarketingHistoryEvent_campaignId_createdAt_idx" ON "MarketingHistoryEvent"("campaignId", "createdAt");

ALTER TABLE "MarketingWorkspaceControl" ADD CONSTRAINT "MarketingWorkspaceControl_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingCampaign" ADD CONSTRAINT "MarketingCampaign_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingCampaignStep" ADD CONSTRAINT "MarketingCampaignStep_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingEnrollment" ADD CONSTRAINT "MarketingEnrollment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingEnrollment" ADD CONSTRAINT "MarketingEnrollment_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingEnrollment" ADD CONSTRAINT "MarketingEnrollment_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingDelivery" ADD CONSTRAINT "MarketingDelivery_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingDelivery" ADD CONSTRAINT "MarketingDelivery_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingDelivery" ADD CONSTRAINT "MarketingDelivery_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "MarketingEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingDelivery" ADD CONSTRAINT "MarketingDelivery_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "MarketingCampaignStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingDelivery" ADD CONSTRAINT "MarketingDelivery_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingHistoryEvent" ADD CONSTRAINT "MarketingHistoryEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MarketingHistoryEvent" ADD CONSTRAINT "MarketingHistoryEvent_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "MarketingCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MarketingHistoryEvent" ADD CONSTRAINT "MarketingHistoryEvent_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "MarketingEnrollment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MarketingHistoryEvent" ADD CONSTRAINT "MarketingHistoryEvent_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "MarketingDelivery"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "MarketingHistoryEvent" ADD CONSTRAINT "MarketingHistoryEvent_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "MarketingGlobalControl" ("id", "paused", "updatedAt") VALUES ('global', false, CURRENT_TIMESTAMP);
