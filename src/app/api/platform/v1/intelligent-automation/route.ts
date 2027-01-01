import { readPlatformJsonBody } from "@/lib/platform/api/body";
import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import { prisma } from "@/lib/prisma";
import {
  readIntelligentAutomationGlobalControl,
  setIntelligentAutomationGlobalPaused,
} from "@/lib/intelligent-automation/control";

export const runtime = "nodejs";

export async function GET() {
  return runPlatformRouteWithOperator(async () => {
    const [global, workspaces, recent] = await Promise.all([
      readIntelligentAutomationGlobalControl(),
      prisma.workspace.findMany({
        where: { status: { in: ["ACTIVE", "TRIAL"] } },
        select: {
          id: true,
          slug: true,
          name: true,
          intelligentAutomationControl: true,
          _count: { select: { intelligentAutomationRuns: true } },
        },
        orderBy: { name: "asc" },
      }),
      prisma.intelligentAutomationRun.findMany({
        orderBy: { createdAt: "desc" },
        take: 40,
        select: {
          id: true,
          workspaceId: true,
          ruleKey: true,
          status: true,
          skipReason: true,
          summary: true,
          createdAt: true,
        },
      }),
    ]);
    return {
      global,
      workspaces: workspaces.map((workspace) => ({
        id: workspace.id,
        slug: workspace.slug,
        name: workspace.name,
        activated: workspace.intelligentAutomationControl?.activated ?? false,
        paused: workspace.intelligentAutomationControl?.paused ?? false,
        runCount: workspace._count.intelligentAutomationRuns,
      })),
      recent,
    };
  });
}

export async function POST(request: Request) {
  return runPlatformRouteWithOperator(async (operator) => {
    const body = await readPlatformJsonBody<{ paused?: unknown }>(request);
    if (typeof body.paused !== "boolean") {
      throw new PlatformApiError("paused is required", 400, "INVALID_BODY");
    }
    const global = await setIntelligentAutomationGlobalPaused({
      paused: body.paused,
      operatorId: operator.operatorId,
    });
    return { global };
  });
}
