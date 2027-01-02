import { prisma } from "@/lib/prisma";
import {
  AI_SALES_DEFAULT_MONTHLY_LIMIT,
  AI_SALES_MAX_MONTHLY_LIMIT,
} from "@/lib/ai-sales-assistant/policy";

const GLOBAL_ID = "global";

export async function readAiSalesAssistantGlobalControl() {
  const row = await prisma.aiSalesAssistantGlobalControl.findUnique({
    where: { id: GLOBAL_ID },
  });
  return {
    paused: row?.paused ?? false,
    pausedAt: row?.pausedAt ?? null,
    pausedByOperatorId: row?.pausedByOperatorId ?? null,
    defaultMonthlyLimit: row?.defaultMonthlyLimit ?? AI_SALES_DEFAULT_MONTHLY_LIMIT,
  };
}

export async function setAiSalesAssistantGlobalPaused(input: {
  paused: boolean;
  operatorId: string;
}) {
  const now = new Date();
  const row = await prisma.aiSalesAssistantGlobalControl.upsert({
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
  await recordAiSalesAssistantAudit({
    operatorId: input.operatorId,
    kind: input.paused ? "global_paused" : "global_resumed",
    summary: input.paused
      ? "AI Sales Assistant emergency disable turned on."
      : "AI Sales Assistant emergency disable cleared.",
  });
  return row;
}

export async function readAiSalesAssistantWorkspaceControl(workspaceId: string) {
  const [global, row] = await Promise.all([
    readAiSalesAssistantGlobalControl(),
    prisma.aiSalesAssistantWorkspaceControl.findUnique({
      where: { workspaceId },
    }),
  ]);
  return {
    activated: row?.activated ?? false,
    activatedAt: row?.activatedAt ?? null,
    paused: row?.paused ?? false,
    pausedAt: row?.pausedAt ?? null,
    summaryEnabled: row?.summaryEnabled ?? false,
    messagesEnabled: row?.messagesEnabled ?? false,
    callPrepEnabled: row?.callPrepEnabled ?? false,
    monthlyLimit: row?.monthlyLimit ?? global.defaultMonthlyLimit,
  };
}

export async function saveAiSalesAssistantWorkspaceControl(input: {
  workspaceId: string;
  operatorId: string;
  activated?: boolean;
  paused?: boolean;
  summaryEnabled?: boolean;
  messagesEnabled?: boolean;
  callPrepEnabled?: boolean;
  monthlyLimit?: number;
}) {
  const current = await prisma.aiSalesAssistantWorkspaceControl.findUnique({
    where: { workspaceId: input.workspaceId },
  });
  const now = new Date();
  const activated = input.activated ?? current?.activated ?? false;
  const monthlyLimit = clampMonthlyLimit(
    input.monthlyLimit ?? current?.monthlyLimit ?? AI_SALES_DEFAULT_MONTHLY_LIMIT,
  );
  const row = await prisma.aiSalesAssistantWorkspaceControl.upsert({
    where: { workspaceId: input.workspaceId },
    create: {
      workspaceId: input.workspaceId,
      activated,
      activatedAt: activated ? now : null,
      paused: input.paused ?? false,
      pausedAt: input.paused ? now : null,
      summaryEnabled: input.summaryEnabled ?? false,
      messagesEnabled: input.messagesEnabled ?? false,
      callPrepEnabled: input.callPrepEnabled ?? false,
      monthlyLimit,
    },
    update: {
      activated,
      activatedAt:
        activated && !current?.activatedAt
          ? now
          : activated
            ? current?.activatedAt ?? now
            : current?.activatedAt ?? null,
      paused: input.paused ?? current?.paused ?? false,
      pausedAt:
        input.paused === true
          ? now
          : input.paused === false
            ? null
            : current?.pausedAt ?? null,
      summaryEnabled: input.summaryEnabled ?? current?.summaryEnabled ?? false,
      messagesEnabled: input.messagesEnabled ?? current?.messagesEnabled ?? false,
      callPrepEnabled: input.callPrepEnabled ?? current?.callPrepEnabled ?? false,
      monthlyLimit,
    },
  });
  await recordAiSalesAssistantAudit({
    operatorId: input.operatorId,
    workspaceId: input.workspaceId,
    kind: "workspace_updated",
    summary: `Workspace AI Sales Assistant ${row.activated ? "activated" : "inactive"}${row.paused ? ", paused" : ""}.`,
  });
  return row;
}

export async function recordAiSalesAssistantAudit(input: {
  operatorId?: string | null;
  workspaceId?: string | null;
  kind: string;
  summary: string;
}) {
  await prisma.aiSalesAssistantAuditEvent.create({
    data: {
      operatorId: input.operatorId ?? null,
      workspaceId: input.workspaceId ?? null,
      kind: input.kind,
      summary: input.summary.slice(0, 400),
    },
  });
}

export function monthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

function clampMonthlyLimit(value: number): number {
  if (!Number.isFinite(value)) return AI_SALES_DEFAULT_MONTHLY_LIMIT;
  return Math.max(0, Math.min(Math.round(value), AI_SALES_MAX_MONTHLY_LIMIT));
}
