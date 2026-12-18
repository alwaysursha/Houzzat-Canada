import { NextResponse } from "next/server";
import { readWorkspaceListingInventoryMode } from "@/lib/listings/demo/access";
import { syntheticDemoAuthPreviewAllowed } from "@/lib/listings/demo/auth-preview";
import { resolveListingEntitlementContextForRequest } from "@/lib/tenancy/listing-entitlement";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * Live demo-inventory check for the guest sign-in preview.
 * Reads the saved mode on every request and writes nothing.
 */
export async function GET(request: Request) {
  const mlsNumber = new URL(request.url).searchParams.get("mlsNumber") ?? "";
  const context = await resolveListingEntitlementContextForRequest(request);
  const workspaceId = context.resolution.ok
    ? context.resolution.host.workspaceId
    : "";
  const mode = workspaceId
    ? await readWorkspaceListingInventoryMode(workspaceId)
    : "NONE";
  const preview = syntheticDemoAuthPreviewAllowed({
    mode,
    workspaceId,
    mlsNumber,
  });
  return NextResponse.json({ preview }, { headers: NO_STORE });
}
