import { prisma } from "@/lib/prisma";
import { recordMarketingHistory } from "@/lib/marketing/history";
import {
  isEligibleMarketingWorkspaceStatus,
  workerMaySend,
  type MarketingPauseState,
} from "@/lib/marketing/types";

const GLOBAL_ID = "global";

export async function readMarketingGlobalControl() {
  const row = await prisma.marketingGlobalControl.findUnique({
    where: { id: GLOBAL_ID },
  });
  return {
    paused: row?.paused ?? false,
    pausedAt: row?.pausedAt ?? null,
    pausedByOperatorId: row?.pausedByOperatorId ?? null,
    lastWorkerAt: row?.lastWorkerAt ?? null,
    lastWorkerOwner: row?.lastWorkerOwner ?? null,
  };
}

const WORKER_LOCK_MS = 9 * 60_000;

export async function claimMarketingWorkerLock(owner: string): Promise<boolean> {
  const now = new Date();
  const until = new Date(now.getTime() + WORKER_LOCK_MS);
  try {
    await prisma.marketingGlobalControl.upsert({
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
  const claimed = await prisma.marketingGlobalControl.updateMany({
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

export async function releaseMarketingWorkerLock(owner: string): Promise<void> {
  await prisma.marketingGlobalControl.updateMany({
    where: { id: GLOBAL_ID, workerLockOwner: owner },
    data: { workerLockUntil: null, workerLockOwner: null },
  });
}

export async function stampMarketingWorkerRun(owner: string): Promise<void> {
  await prisma.marketingGlobalControl.updateMany({
    where: { id: GLOBAL_ID },
    data: { lastWorkerAt: new Date(), lastWorkerOwner: owner },
  });
}

export async function setMarketingGlobalPaused(input: {
  paused: boolean;
  operatorId: string;
}) {
  const now = new Date();
  const row = await prisma.marketingGlobalControl.upsert({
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
  return row;
}

export async function readMarketingWorkspaceControl(workspaceId: string) {
  const [workspace, control, global] = await Promise.all([
    prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true, status: true, name: true, slug: true },
    }),
    prisma.marketingWorkspaceControl.findUnique({
      where: { workspaceId },
    }),
    readMarketingGlobalControl(),
  ]);
  const eligible = isEligibleMarketingWorkspaceStatus(workspace?.status);
  return {
    workspaceId,
    workspaceStatus: workspace?.status ?? null,
    eligible,
    enabled: control?.enabled ?? eligible,
    paused: control?.paused ?? false,
    pausedAt: control?.pausedAt ?? null,
    globalPaused: global.paused,
    quietHoursStart: control?.quietHoursStart ?? null,
    quietHoursEnd: control?.quietHoursEnd ?? null,
    timeZone: control?.timeZone ?? "America/Toronto",
    maxPerLeadPerDay: control?.maxPerLeadPerDay ?? 3,
  };
}

export async function saveMarketingWorkspaceSettings(input: {
  workspaceId: string;
  quietHoursStart?: number | null;
  quietHoursEnd?: number | null;
  timeZone?: string;
  maxPerLeadPerDay?: number;
}) {
  return prisma.marketingWorkspaceControl.upsert({
    where: { workspaceId: input.workspaceId },
    create: {
      workspaceId: input.workspaceId,
      quietHoursStart: input.quietHoursStart ?? null,
      quietHoursEnd: input.quietHoursEnd ?? null,
      timeZone: input.timeZone?.trim() || "America/Toronto",
      maxPerLeadPerDay: input.maxPerLeadPerDay ?? 3,
    },
    update: {
      ...(input.quietHoursStart !== undefined
        ? { quietHoursStart: input.quietHoursStart }
        : {}),
      ...(input.quietHoursEnd !== undefined
        ? { quietHoursEnd: input.quietHoursEnd }
        : {}),
      ...(input.timeZone ? { timeZone: input.timeZone.trim() } : {}),
      ...(input.maxPerLeadPerDay !== undefined
        ? { maxPerLeadPerDay: input.maxPerLeadPerDay }
        : {}),
    },
  });
}

export async function setMarketingWorkspaceControl(input: {
  workspaceId: string;
  enabled?: boolean;
  paused?: boolean;
  operatorId: string;
}) {
  const now = new Date();
  const existing = await prisma.marketingWorkspaceControl.findUnique({
    where: { workspaceId: input.workspaceId },
  });
  const enabled = input.enabled ?? existing?.enabled ?? true;
  const paused = input.paused ?? existing?.paused ?? false;
  const row = await prisma.marketingWorkspaceControl.upsert({
    where: { workspaceId: input.workspaceId },
    create: {
      workspaceId: input.workspaceId,
      enabled,
      paused,
      pausedAt: paused ? now : null,
      pausedByOperatorId: paused ? input.operatorId : null,
    },
    update: {
      enabled,
      paused,
      pausedAt: paused ? now : null,
      pausedByOperatorId: paused ? input.operatorId : null,
    },
  });
  if (input.paused === true) {
    await recordMarketingHistory({
      workspaceId: input.workspaceId,
      kind: "workspace_paused",
      summary: "Workspace marketing paused",
    });
  } else if (input.paused === false) {
    await recordMarketingHistory({
      workspaceId: input.workspaceId,
      kind: "workspace_resumed",
      summary: "Workspace marketing resumed",
    });
  }
  return row;
}

export async function loadMarketingPauseState(input: {
  workspaceId: string;
  campaignStatus?: MarketingPauseState["campaignStatus"];
}): Promise<MarketingPauseState> {
  const [global, workspace] = await Promise.all([
    readMarketingGlobalControl(),
    readMarketingWorkspaceControl(input.workspaceId),
  ]);
  return {
    globalPaused: global.paused,
    workspaceEnabled: workspace.enabled && workspace.eligible,
    workspacePaused: workspace.paused,
    campaignStatus: input.campaignStatus ?? null,
  };
}

export async function marketingWorkerBlockedReason(
  workspaceId: string,
  campaignStatus: MarketingPauseState["campaignStatus"],
): Promise<string | null> {
  const state = await loadMarketingPauseState({ workspaceId, campaignStatus });
  if (workerMaySend(state)) return null;
  if (state.globalPaused) return "global_paused";
  if (!state.workspaceEnabled) return "workspace_disabled";
  if (state.workspacePaused) return "workspace_paused";
  return "campaign_inactive";
}
