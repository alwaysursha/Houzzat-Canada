import { NextResponse } from "next/server";
import { requireAgentPropertiesContext } from "@/lib/agent/properties/access";
import { resolveAgentPropertyEntitlement } from "@/lib/agent/properties/entitlement";
import { loadListingForDetailPage } from "@/lib/listings/load-listing-for-detail";
import {
  saveListingForUser,
  unsaveListingForUser,
} from "@/lib/mobile/v2/saved-listings";
import { highOctaneMustHideSyntheticListing } from "@/lib/tenancy/templates/high-octane-public-showcase";

export const runtime = "nodejs";

async function assertEntitledListing(request: Request, mlsNumber: string) {
  const entitlement = await resolveAgentPropertyEntitlement(request);
  if (
    highOctaneMustHideSyntheticListing({
      workspaceSlug: entitlement.workspaceSlug,
      mlsNumber,
    })
  ) {
    return false;
  }
  const listing = await loadListingForDetailPage(mlsNumber, {
    entitlement: entitlement.entitlement,
    entitlementFilteringEnabled: true,
    stagingSnapshotVisible: entitlement.stagingSnapshotVisible,
  });
  return Boolean(listing);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ mlsNumber: string }> },
) {
  try {
    const access = await requireAgentPropertiesContext(request);
    if (!access.ok) return access.response;

    const { mlsNumber: raw } = await context.params;
    const mlsNumber = decodeURIComponent(raw).trim();
    if (!mlsNumber) {
      return NextResponse.json(
        { ok: false, error: "Missing MLS number" },
        { status: 400 },
      );
    }

    const entitled = await assertEntitledListing(request, mlsNumber);
    if (!entitled) {
      return NextResponse.json(
        { ok: false, error: "Listing not found" },
        { status: 404 },
      );
    }

    const result = await saveListingForUser(access.ctx.user.id, mlsNumber);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.message },
        { status: result.status },
      );
    }

    return NextResponse.json({
      ok: true,
      data: { saved: true, mlsNumber: mlsNumber.toUpperCase() },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ mlsNumber: string }> },
) {
  try {
    const access = await requireAgentPropertiesContext(request);
    if (!access.ok) return access.response;

    const { mlsNumber: raw } = await context.params;
    const mlsNumber = decodeURIComponent(raw).trim();
    if (!mlsNumber) {
      return NextResponse.json(
        { ok: false, error: "Missing MLS number" },
        { status: 400 },
      );
    }

    await unsaveListingForUser(access.ctx.user.id, mlsNumber);
    return NextResponse.json({
      ok: true,
      data: { saved: false, mlsNumber: mlsNumber.toUpperCase() },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
