import { readPlatformJsonBody } from "@/lib/platform/api/body";
import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import { prisma } from "@/lib/prisma";
import {
  readMarketingGlobalControl,
  setMarketingGlobalPaused,
} from "@/lib/marketing/control";
import { recordMarketingHistory } from "@/lib/marketing/history";

export const runtime = "nodejs";

export async function GET() {
  return runPlatformRouteWithOperator(async () => {
    const [global, workspaces] = await Promise.all([
      readMarketingGlobalControl(),
      prisma.workspace.findMany({
        where: { status: { in: ["ACTIVE", "TRIAL"] } },
        select: {
          id: true,
          slug: true,
          name: true,
          status: true,
          marketingControl: true,
          _count: { select: { marketingCampaigns: true } },
        },
        orderBy: { name: "asc" },
      }),
    ]);
    return {
      global,
      workspaces: workspaces.map((workspace) => ({
        id: workspace.id,
        slug: workspace.slug,
        name: workspace.name,
        status: workspace.status,
        enabled: workspace.marketingControl?.enabled ?? true,
        paused: workspace.marketingControl?.paused ?? false,
        campaignCount: workspace._count.marketingCampaigns,
      })),
    };
  });
}

export async function POST(request: Request) {
  return runPlatformRouteWithOperator(async (operator) => {
    const body = await readPlatformJsonBody<{ paused?: unknown }>(request);
    if (typeof body.paused !== "boolean") {
      throw new PlatformApiError("paused is required", 400, "INVALID_BODY");
    }
    const global = await setMarketingGlobalPaused({
      paused: body.paused,
      operatorId: operator.operatorId,
    });
    const firstWorkspace = await prisma.workspace.findFirst({
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
    if (firstWorkspace) {
      await recordMarketingHistory({
        workspaceId: firstWorkspace.id,
        kind: body.paused ? "global_paused" : "global_resumed",
        summary: body.paused
          ? "Global marketing pause enabled"
          : "Global marketing pause cleared",
      });
    }
    return { global };
  });
}
