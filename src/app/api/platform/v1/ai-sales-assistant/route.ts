import { readPlatformJsonBody } from "@/lib/platform/api/body";
import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import { prisma } from "@/lib/prisma";
import { aiProviderConfigured, aiProviderModel } from "@/lib/ai/provider";
import {
  monthStart,
  readAiSalesAssistantGlobalControl,
  setAiSalesAssistantGlobalPaused,
} from "@/lib/ai-sales-assistant/control";

export const runtime = "nodejs";

export async function GET() {
  return runPlatformRouteWithOperator(async () => {
    const since = monthStart();
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [global, workspaces, usage, errors, audit] = await Promise.all([
      readAiSalesAssistantGlobalControl(),
      prisma.workspace.findMany({
        where: { status: { in: ["ACTIVE", "TRIAL"] } },
        select: {
          id: true,
          slug: true,
          name: true,
          aiSalesAssistantControl: true,
        },
        orderBy: { name: "asc" },
      }),
      prisma.aiSalesAssistantUsageEvent.groupBy({
        by: ["workspaceId"],
        where: { createdAt: { gte: since }, cached: false, status: "OK" },
        _count: { _all: true },
        _sum: { estimatedCostUsd: true, inputTokens: true, outputTokens: true },
      }),
      prisma.aiSalesAssistantUsageEvent.findMany({
        where: { status: "FAILED", createdAt: { gte: weekAgo } },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          workspaceId: true,
          feature: true,
          error: true,
          createdAt: true,
        },
      }),
      prisma.aiSalesAssistantAuditEvent.findMany({
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
    ]);
    const usageByWorkspace = new Map(
      usage.map((row) => [row.workspaceId, row]),
    );
    return {
      global,
      provider: {
        configured: aiProviderConfigured(),
        name: aiProviderConfigured() ? "openai" : "template",
        model: aiProviderConfigured() ? aiProviderModel() : "template",
      },
      workspaces: workspaces.map((workspace) => {
        const row = usageByWorkspace.get(workspace.id);
        return {
          id: workspace.id,
          slug: workspace.slug,
          name: workspace.name,
          activated: workspace.aiSalesAssistantControl?.activated ?? false,
          paused: workspace.aiSalesAssistantControl?.paused ?? false,
          summaryEnabled:
            workspace.aiSalesAssistantControl?.summaryEnabled ?? false,
          messagesEnabled:
            workspace.aiSalesAssistantControl?.messagesEnabled ?? false,
          callPrepEnabled:
            workspace.aiSalesAssistantControl?.callPrepEnabled ?? false,
          monthlyLimit:
            workspace.aiSalesAssistantControl?.monthlyLimit ??
            global.defaultMonthlyLimit,
          usedThisMonth: row?._count._all ?? 0,
          estimatedCostUsd: row?._sum.estimatedCostUsd ?? 0,
        };
      }),
      totals: {
        generations: usage.reduce((sum, row) => sum + row._count._all, 0),
        estimatedCostUsd: usage.reduce(
          (sum, row) => sum + (row._sum.estimatedCostUsd ?? 0),
          0,
        ),
      },
      errors,
      audit,
    };
  });
}

export async function POST(request: Request) {
  return runPlatformRouteWithOperator(async (operator) => {
    const body = await readPlatformJsonBody<{ paused?: unknown }>(request);
    if (typeof body.paused !== "boolean") {
      throw new PlatformApiError("paused is required", 400, "INVALID_BODY");
    }
    const global = await setAiSalesAssistantGlobalPaused({
      paused: body.paused,
      operatorId: operator.operatorId,
    });
    return { global };
  });
}
