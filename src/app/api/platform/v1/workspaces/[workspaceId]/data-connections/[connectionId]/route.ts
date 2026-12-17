import { readPlatformJsonBody } from "@/lib/platform/api/body";
import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import {
  activateMlsConnection,
  setMlsConnectionStatus,
  testMlsConnection,
} from "@/lib/platform/data-connections/manage";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ workspaceId: string; connectionId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const { workspaceId, connectionId } = await context.params;
  return runPlatformRouteWithOperator(async (operator) => {
    const body = await readPlatformJsonBody<{ action?: unknown }>(request);
    switch (body.action) {
      case "test":
        return testMlsConnection({
          db: prisma,
          operatorId: operator.operatorId,
          workspaceId,
          connectionId,
        });
      case "activate":
        return activateMlsConnection({
          db: prisma,
          operatorId: operator.operatorId,
          workspaceId,
          connectionId,
        });
      case "suspend":
        return setMlsConnectionStatus({
          db: prisma,
          operatorId: operator.operatorId,
          workspaceId,
          connectionId,
          status: "SUSPENDED",
        });
      case "disconnect":
        return setMlsConnectionStatus({
          db: prisma,
          operatorId: operator.operatorId,
          workspaceId,
          connectionId,
          status: "DISCONNECTED",
        });
      default:
        throw new PlatformApiError("Choose a connection action.", 400, "INVALID_ACTION");
    }
  });
}
