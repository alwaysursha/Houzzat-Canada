import { readPlatformJsonBody } from "@/lib/platform/api/body";
import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import {
  setPlatformCampaignStatus,
  updatePlatformCampaign,
} from "@/lib/marketing/library";
import { MarketingActionError } from "@/lib/marketing/campaigns";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ libraryKey: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const { libraryKey } = await context.params;
  return runPlatformRouteWithOperator(async (operator) => {
    try {
      const body = await readPlatformJsonBody<{
        status?: unknown;
        name?: unknown;
        description?: unknown;
        triggerActive?: unknown;
      }>(request);
      if (
        body.status === "DRAFT" ||
        body.status === "PUBLISHED" ||
        body.status === "RETIRED"
      ) {
        return setPlatformCampaignStatus({
          libraryKey,
          status: body.status,
          operatorId: operator.operatorId,
        });
      }
      return updatePlatformCampaign({
        libraryKey,
        name: typeof body.name === "string" ? body.name : undefined,
        description:
          typeof body.description === "string" ? body.description : undefined,
        triggerActive:
          typeof body.triggerActive === "boolean"
            ? body.triggerActive
            : undefined,
        operatorId: operator.operatorId,
      });
    } catch (error) {
      if (error instanceof MarketingActionError) {
        throw new PlatformApiError(error.message, error.status, error.code);
      }
      throw error;
    }
  });
}
