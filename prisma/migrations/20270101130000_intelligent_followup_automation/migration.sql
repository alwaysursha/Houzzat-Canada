-- Additive Intelligent Follow-up Automation tables.
-- Does not activate rules, enroll leads, create tasks, or send notifications.

CREATE TYPE "IntelligentAutomationRunStatus" AS ENUM ('PENDING', 'CREATED', 'NOTIFIED', 'SKIPPED', 'FAILED');

CREATE TABLE "IntelligentAutomationGlobalControl" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "pausedAt" TIMESTAMP(3),
    "pausedByOperatorId" TEXT,
    "workerLockUntil" TIMESTAMP(3),
    "workerLockOwner" TEXT,
    "lastWorkerAt" TIMESTAMP(3),
    "lastWorkerOwner" TEXT,
    "checkpointWorkspaceId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntelligentAutomationGlobalControl_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IntelligentAutomationWorkspaceControl" (
    "workspaceId" TEXT NOT NULL,
    "activated" BOOLEAN NOT NULL DEFAULT false,
    "activatedAt" TIMESTAMP(3),
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "pausedAt" TIMESTAMP(3),
    "quietHoursStart" INTEGER,
    "quietHoursEnd" INTEGER,
    "timeZone" TEXT NOT NULL DEFAULT 'America/Toronto',
    "maxActionsPerLeadPerDay" INTEGER NOT NULL DEFAULT 3,
    "maxActionsPerDay" INTEGER NOT NULL DEFAULT 40,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntelligentAutomationWorkspaceControl_pkey" PRIMARY KEY ("workspaceId")
);

CREATE TABLE "IntelligentAutomationRule" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "delayMinutes" INTEGER NOT NULL DEFAULT 60,
    "cooldownMinutes" INTEGER NOT NULL DEFAULT 1440,
    "createTask" BOOLEAN NOT NULL DEFAULT true,
    "notifyStaff" BOOLEAN NOT NULL DEFAULT false,
    "taskType" "AgentTaskType" NOT NULL DEFAULT 'TODO',
    "dueMinutes" INTEGER NOT NULL DEFAULT 60,
    "threshold" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntelligentAutomationRule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IntelligentAutomationRun" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "ruleKey" TEXT NOT NULL,
    "leadId" TEXT,
    "agentId" TEXT,
    "status" "IntelligentAutomationRunStatus" NOT NULL DEFAULT 'PENDING',
    "skipReason" TEXT,
    "taskId" TEXT,
    "notified" BOOLEAN NOT NULL DEFAULT false,
    "idempotencyKey" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntelligentAutomationRun_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "IntelligentAutomationRule_workspaceId_key_key" ON "IntelligentAutomationRule"("workspaceId", "key");
CREATE INDEX "IntelligentAutomationRule_workspaceId_enabled_idx" ON "IntelligentAutomationRule"("workspaceId", "enabled");
CREATE UNIQUE INDEX "IntelligentAutomationRun_idempotencyKey_key" ON "IntelligentAutomationRun"("idempotencyKey");
CREATE INDEX "IntelligentAutomationRun_workspaceId_createdAt_idx" ON "IntelligentAutomationRun"("workspaceId", "createdAt");
CREATE INDEX "IntelligentAutomationRun_workspaceId_ruleKey_createdAt_idx" ON "IntelligentAutomationRun"("workspaceId", "ruleKey", "createdAt");
CREATE INDEX "IntelligentAutomationRun_leadId_createdAt_idx" ON "IntelligentAutomationRun"("leadId", "createdAt");

ALTER TABLE "IntelligentAutomationWorkspaceControl" ADD CONSTRAINT "IntelligentAutomationWorkspaceControl_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IntelligentAutomationRule" ADD CONSTRAINT "IntelligentAutomationRule_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IntelligentAutomationRun" ADD CONSTRAINT "IntelligentAutomationRun_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
