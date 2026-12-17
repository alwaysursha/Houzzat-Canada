import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import { writePlatformAuditEvent } from "@/lib/platform/audit";
import {
  inspectOwnerSignatureProfile,
  ownerProfileChangedFieldNames,
  updateOwnerSignatureProfile,
} from "@/lib/platform/agent/owner-signature-profile";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ workspaceId: string }> };

/** MASTER_ADMIN — read the owner agent signature profile. Does not send email. */
export async function GET(_request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async () =>
    inspectOwnerSignatureProfile(prisma, workspaceId),
  );
}

/** MASTER_ADMIN — prepare the existing owner profile. Omitted fields stay unchanged. */
export async function PATCH(request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  const body = (await request.json().catch(() => null)) as unknown;
  return runPlatformRouteWithOperator(async (operator) => {
    const profile = await updateOwnerSignatureProfile(prisma, workspaceId, body ?? {});
    await writePlatformAuditEvent(
      {
        actorOperatorId: operator.operatorId,
        actorType: "OPERATOR",
        action: "WORKSPACE_OWNER_PROFILE_PREPARED",
        entityType: "Workspace",
        entityId: workspaceId,
        summary: "Master Admin prepared the owner professional profile",
        metadata: {
          workspaceId,
          userId: profile.userId,
          fields: ownerProfileChangedFieldNames(body),
        },
      },
      prisma,
    );
    return profile;
  });
}
