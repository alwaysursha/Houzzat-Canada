import { readPlatformJsonBody } from "@/lib/platform/api/body";
import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import {
  readMarketingWorkspaceControl,
  setMarketingWorkspaceControl,
} from "@/lib/marketing/control";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ workspaceId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async () =>
    readMarketingWorkspaceControl(workspaceId),
  );
}

export async function POST(request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async (operator) => {
    const body = await readPlatformJsonBody<{
      paused?: unknown;
      enabled?: unknown;
    }>(request);
    if (body.paused !== undefined && typeof body.paused !== "boolean") {
      throw new PlatformApiError("paused must be boolean", 400, "INVALID_BODY");
    }
    if (body.enabled !== undefined && typeof body.enabled !== "boolean") {
      throw new PlatformApiError("enabled must be boolean", 400, "INVALID_BODY");
    }
    return setMarketingWorkspaceControl({
      workspaceId,
      paused: typeof body.paused === "boolean" ? body.paused : undefined,
      enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
      operatorId: operator.operatorId,
    });
  });
}
