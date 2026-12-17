import { NextResponse } from "next/server";
import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import { writePlatformAuditEvent } from "@/lib/platform/audit";
import { prisma } from "@/lib/prisma";
import {
  clearWorkspaceBrandingAssetById,
  saveWorkspaceBrandingAssetById,
} from "@/lib/tenancy/branding-assets/manage";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ workspaceId: string }> };

/**
 * MASTER_ADMIN — upload a workspace branding asset.
 * Uses the existing validator and object store. Does not change User.image.
 */
export async function POST(request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", message: "File required." },
      { status: 400 },
    );
  }
  const file = form.get("file");
  const kind = form.get("kind");
  return runPlatformRouteWithOperator(async (operator) => {
    if (!(file instanceof File)) {
      throw new PlatformApiError("File required.", 400, "VALIDATION_ERROR");
    }
    const saved = await saveWorkspaceBrandingAssetById({
      workspaceId,
      kind,
      file,
      prisma,
    });
    await writePlatformAuditEvent(
      {
        actorOperatorId: operator.operatorId,
        actorType: "OPERATOR",
        action: "WORKSPACE_BRANDING_ASSET_UPDATED",
        entityType: "Workspace",
        entityId: workspaceId,
        summary: "Master Admin replaced a workspace branding asset",
        metadata: { workspaceId, kind: typeof kind === "string" ? kind : "unknown" },
      },
      prisma,
    );
    return saved;
  });
}

/** MASTER_ADMIN — remove one branding asset. Does not remove the agent headshot. */
export async function DELETE(request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  const kind = new URL(request.url).searchParams.get("kind");
  return runPlatformRouteWithOperator(async (operator) => {
    const saved = await clearWorkspaceBrandingAssetById({
      workspaceId,
      kind,
      prisma,
    });
    await writePlatformAuditEvent(
      {
        actorOperatorId: operator.operatorId,
        actorType: "OPERATOR",
        action: "WORKSPACE_BRANDING_ASSET_CLEARED",
        entityType: "Workspace",
        entityId: workspaceId,
        summary: "Master Admin cleared a workspace branding asset",
        metadata: { workspaceId, kind: kind ?? "unknown" },
      },
      prisma,
    );
    return saved;
  });
}
