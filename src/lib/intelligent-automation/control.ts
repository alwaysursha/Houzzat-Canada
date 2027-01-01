import { prisma } from "@/lib/prisma";
import {
  INTELLIGENT_AUTOMATION_DEFAULTS,
  type IntelligentAutomationRuleKey,
} from "@/lib/intelligent-automation/policy";
import { isEligibleMarketingWorkspaceStatus } from "@/lib/marketing/types";

const GLOBAL_ID = "global";
const WORKER_LOCK_MS = 9 * 60_000;

export async function readIntelligentAutomationGlobalControl() {
  const row = await prisma.intelligentAutomationGlobalControl.findUnique({
    where: { id: GLOBAL_ID },
  });
  return {
    paused: row?.paused ?? false,
    pausedAt: row?.pausedAt ?? null,
    pausedByOperatorId: row?.pausedByOperatorId ?? null,
    lastWorkerAt: row?.lastWorkerAt ?? null,
    lastWorkerOwner: row?.lastWorkerOwner ?? null,
    checkpointWorkspaceId: row?.checkpointWorkspaceId ?? null,
  };
}

export async function claimIntelligentAutomationWorkerLock(
  owner: string,
): Promise<boolean> {
  const now = new Date();
  const until = new Date(now.getTime() + WORKER_LOCK_MS);
  try {
    await prisma.intelligentAutomationGlobalControl.upsert({
      where: { id: GLOBAL_ID },
      create: {
        id: GLOBAL_ID,
        workerLockUntil: until,
        workerLockOwner: owner,
      },
      update: {},
    });
  } catch {
    // Another worker created the singleton row first.
  }
  const claimed = await prisma.intelligentAutomationGlobalControl.updateMany({
    where: {
      id: GLOBAL_ID,
      OR: [
        { workerLockUntil: null },
        { workerLockUntil: { lt: now } },
        { workerLockOwner: owner },
      ],
    },
    data: {
      workerLockUntil: until,
      workerLockOwner: owner,
    },
  });
  return claimed.count === 1;
}

export async function releaseIntelligentAutomationWorkerLock(
  owner: string,
): Promise<void> {
  await prisma.intelligentAutomationGlobalControl.updateMany({
    where: { id: GLOBAL_ID, workerLockOwner: owner },
    data: { workerLockUntil: null, workerLockOwner: null },
  });
}

export async function stampIntelligentAutomationWorkerRun(
  owner: string,
  checkpointWorkspaceId?: string | null,
): Promise<void> {
  await prisma.intelligentAutomationGlobalControl.updateMany({
    where: { id: GLOBAL_ID },
    data: {
      lastWorkerAt: new Date(),
      lastWorkerOwner: owner,
      ...(checkpointWorkspaceId !== undefined
        ? { checkpointWorkspaceId }
        : {}),
    },
  });
}

export async function setIntelligentAutomationGlobalPaused(input: {
  paused: boolean;
  operatorId: string;
}) {
  const now = new Date();
  return prisma.intelligentAutomationGlobalControl.upsert({
    where: { id: GLOBAL_ID },
    create: {
      id: GLOBAL_ID,
      paused: input.paused,
      pausedAt: input.paused ? now : null,
      pausedByOperatorId: input.paused ? input.operatorId : null,
    },
    update: {
      paused: input.paused,
      pausedAt: input.paused ? now : null,
      pausedByOperatorId: input.paused ? input.operatorId : null,
    },
  });
}

export async function readIntelligentAutomationWorkspaceControl(
  workspaceId: string,
) {
  const [workspace, row] = await Promise.all([
    prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { status: true },
    }),
    prisma.intelligentAutomationWorkspaceControl.findUnique({
      where: { workspaceId },
    }),
  ]);
  return {
    eligible: isEligibleMarketingWorkspaceStatus(workspace?.status),
    activated: row?.activated ?? false,
    activatedAt: row?.activatedAt ?? null,
    paused: row?.paused ?? false,
    pausedAt: row?.pausedAt ?? null,
    quietHoursStart: row?.quietHoursStart ?? null,
    quietHoursEnd: row?.quietHoursEnd ?? null,
    timeZone: row?.timeZone ?? "America/Toronto",
    maxActionsPerLeadPerDay: row?.maxActionsPerLeadPerDay ?? 3,
    maxActionsPerDay: row?.maxActionsPerDay ?? 40,
  };
}

export async function ensureIntelligentAutomationDefaults(workspaceId: string) {
  await prisma.intelligentAutomationWorkspaceControl.upsert({
    where: { workspaceId },
    create: { workspaceId, activated: false },
    update: {},
  });
  for (const rule of INTELLIGENT_AUTOMATION_DEFAULTS) {
    await prisma.intelligentAutomationRule.upsert({
      where: { workspaceId_key: { workspaceId, key: rule.key } },
      create: {
        workspaceId,
        key: rule.key,
        enabled: false,
        delayMinutes: rule.delayMinutes,
        cooldownMinutes: rule.cooldownMinutes,
        createTask: rule.createTask,
        notifyStaff: rule.notifyStaff,
        taskType: rule.taskType,
        dueMinutes: rule.dueMinutes,
        threshold: rule.threshold,
      },
      update: {},
    });
  }
}

export async function saveIntelligentAutomationWorkspaceSettings(input: {
  workspaceId: string;
  activated?: boolean;
  paused?: boolean;
  quietHoursStart?: number | null;
  quietHoursEnd?: number | null;
  timeZone?: string;
  maxActionsPerLeadPerDay?: number;
  maxActionsPerDay?: number;
}) {
  await ensureIntelligentAutomationDefaults(input.workspaceId);
  const current = await prisma.intelligentAutomationWorkspaceControl.findUnique({
    where: { workspaceId: input.workspaceId },
  });
  const now = new Date();
  const activated = input.activated ?? current?.activated ?? false;
  const activatedAt =
    activated && !current?.activatedAt ? now : (current?.activatedAt ?? null);
  return prisma.intelligentAutomationWorkspaceControl.update({
    where: { workspaceId: input.workspaceId },
    data: {
      activated,
      activatedAt: activated ? activatedAt : current?.activatedAt ?? null,
      paused: input.paused ?? current?.paused ?? false,
      pausedAt:
        input.paused === true
          ? now
          : input.paused === false
            ? null
            : current?.pausedAt ?? null,
      quietHoursStart:
        input.quietHoursStart === undefined
          ? current?.quietHoursStart
          : input.quietHoursStart,
      quietHoursEnd:
        input.quietHoursEnd === undefined
          ? current?.quietHoursEnd
          : input.quietHoursEnd,
      timeZone: input.timeZone ?? current?.timeZone ?? "America/Toronto",
      maxActionsPerLeadPerDay:
        input.maxActionsPerLeadPerDay ?? current?.maxActionsPerLeadPerDay ?? 3,
      maxActionsPerDay:
        input.maxActionsPerDay ?? current?.maxActionsPerDay ?? 40,
    },
  });
}

export async function saveIntelligentAutomationRule(input: {
  workspaceId: string;
  key: IntelligentAutomationRuleKey;
  enabled?: boolean;
  delayMinutes?: number;
  cooldownMinutes?: number;
  createTask?: boolean;
  notifyStaff?: boolean;
  taskType?: "CALL" | "EMAIL" | "TODO";
  dueMinutes?: number;
  threshold?: number | null;
}) {
  await ensureIntelligentAutomationDefaults(input.workspaceId);
  return prisma.intelligentAutomationRule.update({
    where: {
      workspaceId_key: { workspaceId: input.workspaceId, key: input.key },
    },
    data: {
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...(input.delayMinutes !== undefined
        ? { delayMinutes: Math.max(0, Math.min(input.delayMinutes, 7 * 24 * 60)) }
        : {}),
      ...(input.cooldownMinutes !== undefined
        ? {
            cooldownMinutes: Math.max(
              15,
              Math.min(input.cooldownMinutes, 30 * 24 * 60),
            ),
          }
        : {}),
      ...(input.createTask !== undefined ? { createTask: input.createTask } : {}),
      ...(input.notifyStaff !== undefined
        ? { notifyStaff: input.notifyStaff }
        : {}),
      ...(input.taskType !== undefined ? { taskType: input.taskType } : {}),
      ...(input.dueMinutes !== undefined
        ? { dueMinutes: Math.max(0, Math.min(input.dueMinutes, 7 * 24 * 60)) }
        : {}),
      ...(input.threshold !== undefined ? { threshold: input.threshold } : {}),
    },
  });
}
