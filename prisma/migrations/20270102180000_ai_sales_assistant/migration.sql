-- Additive AI Sales Assistant controls, usage, cache, and audit.
-- Does not activate workspaces, generate copy, or send messages.

CREATE TABLE "AiSalesAssistantGlobalControl" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "pausedAt" TIMESTAMP(3),
    "pausedByOperatorId" TEXT,
    "defaultMonthlyLimit" INTEGER NOT NULL DEFAULT 400,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiSalesAssistantGlobalControl_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AiSalesAssistantWorkspaceControl" (
    "workspaceId" TEXT NOT NULL,
    "activated" BOOLEAN NOT NULL DEFAULT false,
    "activatedAt" TIMESTAMP(3),
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "pausedAt" TIMESTAMP(3),
    "summaryEnabled" BOOLEAN NOT NULL DEFAULT false,
    "messagesEnabled" BOOLEAN NOT NULL DEFAULT false,
    "callPrepEnabled" BOOLEAN NOT NULL DEFAULT false,
    "monthlyLimit" INTEGER NOT NULL DEFAULT 400,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiSalesAssistantWorkspaceControl_pkey" PRIMARY KEY ("workspaceId")
);

CREATE TABLE "AiSalesAssistantUsageEvent" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "agentId" TEXT,
    "leadId" TEXT,
    "feature" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "estimatedCostUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cached" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiSalesAssistantUsageEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AiSalesAssistantCache" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "cacheKey" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiSalesAssistantCache_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AiSalesAssistantAuditEvent" (
    "id" TEXT NOT NULL,
    "operatorId" TEXT,
    "workspaceId" TEXT,
    "kind" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiSalesAssistantAuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AiSalesAssistantCache_workspaceId_leadId_cacheKey_key" ON "AiSalesAssistantCache"("workspaceId", "leadId", "cacheKey");
CREATE INDEX "AiSalesAssistantCache_workspaceId_updatedAt_idx" ON "AiSalesAssistantCache"("workspaceId", "updatedAt");
CREATE INDEX "AiSalesAssistantUsageEvent_workspaceId_createdAt_idx" ON "AiSalesAssistantUsageEvent"("workspaceId", "createdAt");
CREATE INDEX "AiSalesAssistantUsageEvent_leadId_feature_createdAt_idx" ON "AiSalesAssistantUsageEvent"("leadId", "feature", "createdAt");
CREATE INDEX "AiSalesAssistantUsageEvent_status_createdAt_idx" ON "AiSalesAssistantUsageEvent"("status", "createdAt");
CREATE INDEX "AiSalesAssistantAuditEvent_createdAt_idx" ON "AiSalesAssistantAuditEvent"("createdAt");
CREATE INDEX "AiSalesAssistantAuditEvent_workspaceId_createdAt_idx" ON "AiSalesAssistantAuditEvent"("workspaceId", "createdAt");

ALTER TABLE "AiSalesAssistantWorkspaceControl" ADD CONSTRAINT "AiSalesAssistantWorkspaceControl_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AiSalesAssistantUsageEvent" ADD CONSTRAINT "AiSalesAssistantUsageEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
