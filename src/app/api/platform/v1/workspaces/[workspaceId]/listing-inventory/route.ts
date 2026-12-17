import { readPlatformJsonBody } from "@/lib/platform/api/body";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import {
  readListingInventoryForAdmin,
  setListingInventoryMode,
} from "@/lib/platform/listing-inventory/manage";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ workspaceId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async () =>
    readListingInventoryForAdmin(prisma, workspaceId),
  );
}

export async function POST(request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async (operator) => {
    const body = await readPlatformJsonBody<{ mode?: unknown }>(request);
    return setListingInventoryMode({
      db: prisma,
      operatorId: operator.operatorId,
      workspaceId,
      mode: body.mode,
    });
  });
}
