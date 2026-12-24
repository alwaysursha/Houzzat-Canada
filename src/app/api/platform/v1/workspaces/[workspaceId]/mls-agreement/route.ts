import { readPlatformJsonBody } from "@/lib/platform/api/body";
import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import { saveWorkspaceMlsAgreement } from "@/lib/platform/mls-agreements/manage";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ workspaceId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async (operator) => {
    const body = await readPlatformJsonBody<{
      organizationId?: unknown;
      providerKey?: unknown;
      agreementIdentifier?: unknown;
      vowAgreementIdentifier?: unknown;
      brokerageName?: unknown;
      idxStatus?: unknown;
      vowStatus?: unknown;
      evidenceNote?: unknown;
    }>(request);
    if (typeof body.organizationId !== "string" || typeof body.providerKey !== "string") {
      throw new PlatformApiError("Choose a board and a provider.", 400, "INVALID_BODY");
    }
    return saveWorkspaceMlsAgreement({
      db: prisma,
      operatorId: operator.operatorId,
      workspaceId,
      organizationId: body.organizationId,
      providerKey: body.providerKey,
      agreementIdentifier: body.agreementIdentifier,
      vowAgreementIdentifier: body.vowAgreementIdentifier,
      brokerageName: body.brokerageName,
      idxStatus: body.idxStatus,
      vowStatus: body.vowStatus,
      evidenceNote: body.evidenceNote,
    });
  });
}
