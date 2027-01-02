import { readPlatformJsonBody } from "@/lib/platform/api/body";
import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import {
  readAiSalesAssistantWorkspaceControl,
  saveAiSalesAssistantWorkspaceControl,
} from "@/lib/ai-sales-assistant/control";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ workspaceId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async () =>
    readAiSalesAssistantWorkspaceControl(workspaceId),
  );
}

export async function POST(request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async (operator) => {
    const body = await readPlatformJsonBody<{
      activated?: unknown;
      paused?: unknown;
      summaryEnabled?: unknown;
      messagesEnabled?: unknown;
      callPrepEnabled?: unknown;
      monthlyLimit?: unknown;
    }>(request);
    for (const key of [
      "activated",
      "paused",
      "summaryEnabled",
      "messagesEnabled",
      "callPrepEnabled",
    ] as const) {
      if (body[key] !== undefined && typeof body[key] !== "boolean") {
        throw new PlatformApiError(`${key} must be boolean`, 400, "INVALID_BODY");
      }
    }
    if (
      body.monthlyLimit !== undefined &&
      (typeof body.monthlyLimit !== "number" || !Number.isFinite(body.monthlyLimit))
    ) {
      throw new PlatformApiError("monthlyLimit must be a number", 400, "INVALID_BODY");
    }
    return saveAiSalesAssistantWorkspaceControl({
      workspaceId,
      operatorId: operator.operatorId,
      activated: typeof body.activated === "boolean" ? body.activated : undefined,
      paused: typeof body.paused === "boolean" ? body.paused : undefined,
      summaryEnabled:
        typeof body.summaryEnabled === "boolean" ? body.summaryEnabled : undefined,
      messagesEnabled:
        typeof body.messagesEnabled === "boolean"
          ? body.messagesEnabled
          : undefined,
      callPrepEnabled:
        typeof body.callPrepEnabled === "boolean"
          ? body.callPrepEnabled
          : undefined,
      monthlyLimit:
        typeof body.monthlyLimit === "number" ? body.monthlyLimit : undefined,
    });
  });
}
