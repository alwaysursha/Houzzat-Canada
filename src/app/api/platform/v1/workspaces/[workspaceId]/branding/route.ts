import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import { writePlatformAuditEvent } from "@/lib/platform/audit";
import {
  loadWorkspaceBrandingForAdmin,
  updateWorkspaceBrandColours,
} from "@/lib/platform/branding/workspace-branding";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ workspaceId: string }> };

/** MASTER_ADMIN — read shared workspace branding. Does not send email. */
export async function GET(_request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async () =>
    loadWorkspaceBrandingForAdmin(prisma, workspaceId),
  );
}

/** MASTER_ADMIN — update brand colours on the existing branding row. */
export async function PATCH(request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  const body = (await request.json().catch(() => null)) as unknown;
  return runPlatformRouteWithOperator(async (operator) => {
    const saved = await updateWorkspaceBrandColours(prisma, workspaceId, body ?? {});
    await writePlatformAuditEvent(
      {
        actorOperatorId: operator.operatorId,
        actorType: "OPERATOR",
        action: "WORKSPACE_BRANDING_UPDATED",
        entityType: "Workspace",
        entityId: workspaceId,
        summary: "Master Admin updated workspace brand colours",
        metadata: { workspaceId, fields: saved.fields },
      },
      prisma,
    );
    return saved.view;
  });
}
