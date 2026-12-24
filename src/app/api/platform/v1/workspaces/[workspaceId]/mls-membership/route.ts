import { readPlatformJsonBody } from "@/lib/platform/api/body";
import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import { verifyWorkspaceMembership } from "@/lib/platform/mls-agreements/manage";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ workspaceId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async (operator) => {
    const body = await readPlatformJsonBody<{
      organizationId?: unknown;
      membershipIdentifier?: unknown;
      evidenceNote?: unknown;
    }>(request);
    if (typeof body.organizationId !== "string") {
      throw new PlatformApiError("Choose a board.", 400, "INVALID_BODY");
    }
    return verifyWorkspaceMembership({
      db: prisma,
      operatorId: operator.operatorId,
      workspaceId,
      organizationId: body.organizationId,
      membershipIdentifier: body.membershipIdentifier,
      evidenceNote: body.evidenceNote,
    });
  });
}
