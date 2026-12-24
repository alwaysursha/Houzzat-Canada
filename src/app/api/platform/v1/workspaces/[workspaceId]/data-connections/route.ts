import { readPlatformJsonBody } from "@/lib/platform/api/body";
import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import { listMlsConnectionAdmin, saveMlsConnection } from "@/lib/platform/data-connections/manage";
import { prisma } from "@/lib/prisma";
import type { WorkspaceConnectionCredentials } from "@/lib/tenancy/data-connection/secrets";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ workspaceId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async () => listMlsConnectionAdmin(prisma, workspaceId));
}

export async function POST(request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async (operator) => {
    const body = await readPlatformJsonBody<{
      organizationId?: unknown;
      providerKey?: unknown;
      capabilities?: unknown;
      idxAuthorized?: unknown;
      vowAuthorized?: unknown;
      credentialMode?: unknown;
      credentials?: WorkspaceConnectionCredentials;
    }>(request);
    if (typeof body.organizationId !== "string" || typeof body.providerKey !== "string") {
      throw new PlatformApiError("Choose a board and a provider.", 400, "INVALID_BODY");
    }
    return saveMlsConnection({
      db: prisma,
      operatorId: operator.operatorId,
      workspaceId,
      organizationId: body.organizationId,
      providerKey: body.providerKey,
      capabilities: body.capabilities,
      idxAuthorized: body.idxAuthorized === true,
      vowAuthorized: body.vowAuthorized === true,
      credentialMode: body.credentialMode,
      credentials: body.credentials,
    });
  });
}
