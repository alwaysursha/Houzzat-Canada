import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  isMarketingAgentReady,
  marketingErrorResponse,
  requireMarketingAgent,
} from "@/lib/marketing/agent-route";
import {
  ensureIntelligentAutomationDefaults,
  readIntelligentAutomationGlobalControl,
  readIntelligentAutomationWorkspaceControl,
  saveIntelligentAutomationRule,
  saveIntelligentAutomationWorkspaceSettings,
} from "@/lib/intelligent-automation/control";
import {
  INTELLIGENT_AUTOMATION_DEFAULTS,
  isIntelligentAutomationRuleKey,
} from "@/lib/intelligent-automation/policy";

export const runtime = "nodejs";

function canConfigure(auth: {
  ctx: { canManageWorkspace: boolean; canSeeTeamLeads: boolean };
}) {
  return auth.ctx.canManageWorkspace || auth.ctx.canSeeTeamLeads;
}

export async function GET(request: Request) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    await ensureIntelligentAutomationDefaults(auth.workspaceId);
    const [control, global, rules, history] = await Promise.all([
      readIntelligentAutomationWorkspaceControl(auth.workspaceId),
      readIntelligentAutomationGlobalControl(),
      prisma.intelligentAutomationRule.findMany({
        where: { workspaceId: auth.workspaceId },
        orderBy: { key: "asc" },
      }),
      prisma.intelligentAutomationRun.findMany({
        where: { workspaceId: auth.workspaceId },
        orderBy: { createdAt: "desc" },
        take: 80,
      }),
    ]);
    const labels = new Map(
      INTELLIGENT_AUTOMATION_DEFAULTS.map((item) => [item.key, item]),
    );
    return NextResponse.json({
      ok: true,
      canConfigure: canConfigure(auth),
      control: {
        ...control,
        globalPaused: global.paused,
        lastWorkerAt: global.lastWorkerAt,
      },
      rules: rules.map((rule) => ({
        ...rule,
        label: labels.get(rule.key as never)?.label ?? rule.key,
        description: labels.get(rule.key as never)?.description ?? "",
      })),
      history,
    });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}

export async function POST(request: Request) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  if (!canConfigure(auth)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const body = (await request.json()) as {
      activated?: unknown;
      paused?: unknown;
      quietHoursStart?: unknown;
      quietHoursEnd?: unknown;
      timeZone?: unknown;
      maxActionsPerLeadPerDay?: unknown;
      maxActionsPerDay?: unknown;
      rule?: {
        key?: unknown;
        enabled?: unknown;
        delayMinutes?: unknown;
        cooldownMinutes?: unknown;
        createTask?: unknown;
        notifyStaff?: unknown;
        taskType?: unknown;
        dueMinutes?: unknown;
        threshold?: unknown;
      };
    };
    if (body.rule && typeof body.rule.key === "string") {
      if (!isIntelligentAutomationRuleKey(body.rule.key)) {
        return NextResponse.json({ error: "Unknown rule" }, { status: 400 });
      }
      const taskType =
        body.rule.taskType === "CALL" ||
        body.rule.taskType === "EMAIL" ||
        body.rule.taskType === "TODO"
          ? body.rule.taskType
          : undefined;
      await saveIntelligentAutomationRule({
        workspaceId: auth.workspaceId,
        key: body.rule.key,
        enabled: typeof body.rule.enabled === "boolean" ? body.rule.enabled : undefined,
        delayMinutes:
          typeof body.rule.delayMinutes === "number"
            ? body.rule.delayMinutes
            : undefined,
        cooldownMinutes:
          typeof body.rule.cooldownMinutes === "number"
            ? body.rule.cooldownMinutes
            : undefined,
        createTask:
          typeof body.rule.createTask === "boolean"
            ? body.rule.createTask
            : undefined,
        notifyStaff:
          typeof body.rule.notifyStaff === "boolean"
            ? body.rule.notifyStaff
            : undefined,
        taskType,
        dueMinutes:
          typeof body.rule.dueMinutes === "number"
            ? body.rule.dueMinutes
            : undefined,
        threshold:
          typeof body.rule.threshold === "number" ? body.rule.threshold : undefined,
      });
    } else {
      await saveIntelligentAutomationWorkspaceSettings({
        workspaceId: auth.workspaceId,
        activated: typeof body.activated === "boolean" ? body.activated : undefined,
        paused: typeof body.paused === "boolean" ? body.paused : undefined,
        quietHoursStart:
          typeof body.quietHoursStart === "number" ? body.quietHoursStart : body.quietHoursStart === null ? null : undefined,
        quietHoursEnd:
          typeof body.quietHoursEnd === "number" ? body.quietHoursEnd : body.quietHoursEnd === null ? null : undefined,
        timeZone: typeof body.timeZone === "string" ? body.timeZone : undefined,
        maxActionsPerLeadPerDay:
          typeof body.maxActionsPerLeadPerDay === "number"
            ? body.maxActionsPerLeadPerDay
            : undefined,
        maxActionsPerDay:
          typeof body.maxActionsPerDay === "number"
            ? body.maxActionsPerDay
            : undefined,
      });
    }
    return GET(request);
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
