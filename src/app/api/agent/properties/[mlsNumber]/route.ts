import { NextResponse } from "next/server";
import { requireAgentPropertiesContext } from "@/lib/agent/properties/access";
import { resolveAgentPropertyEntitlement } from "@/lib/agent/properties/entitlement";
import { buildMobilePropertyDetailDto } from "@/lib/mobile/v2/build-property-detail";
import { isListingSavedByUser } from "@/lib/mobile/v2/saved-listings";
import { loadListingForDetailPage } from "@/lib/listings/load-listing-for-detail";
import { listingPath } from "@/lib/listings/listing-path";
import { resolveCanonicalPublicOrigin } from "@/lib/tenancy/canonical-public-origin";
import { highOctaneMustHideSyntheticListing } from "@/lib/tenancy/templates/high-octane-public-showcase";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ mlsNumber: string }> },
) {
  try {
    const access = await requireAgentPropertiesContext(request);
    if (!access.ok) return access.response;

    const { mlsNumber: raw } = await context.params;
    const mlsNumber = decodeURIComponent(raw).trim().toUpperCase();
    if (!mlsNumber) {
      return NextResponse.json(
        { ok: false, error: "Missing MLS number" },
        { status: 400 },
      );
    }

    const entitlement = await resolveAgentPropertyEntitlement(request);
    if (
      highOctaneMustHideSyntheticListing({
        workspaceSlug: entitlement.workspaceSlug,
        mlsNumber,
      })
    ) {
      return NextResponse.json(
        { ok: false, error: "Listing not found" },
        { status: 404 },
      );
    }

    const listing = await loadListingForDetailPage(mlsNumber, {
      entitlement: entitlement.entitlement,
      entitlementFilteringEnabled: true,
      stagingSnapshotVisible: entitlement.stagingSnapshotVisible,
    });
    if (
      !listing ||
      highOctaneMustHideSyntheticListing({
        workspaceSlug: entitlement.workspaceSlug,
        mlsNumber: listing.mlsNumber,
        dataSource: listing.dataSource,
        isMock: listing.isMock,
      })
    ) {
      return NextResponse.json(
        { ok: false, error: "Listing not found" },
        { status: 404 },
      );
    }

    const detail = buildMobilePropertyDetailDto(listing);
    const publicOrigin = await resolveCanonicalPublicOrigin(
      access.ctx.workspaceId!,
      "houzzat.com",
    );
    const shareUrl = `${publicOrigin.replace(/\/$/, "")}${listingPath(listing)}`;
    const saved = await isListingSavedByUser(access.ctx.user.id, mlsNumber);

    return NextResponse.json({
      ok: true,
      data: {
        detail: {
          ...detail,
          shareUrl,
          publicOrigin: publicOrigin.replace(/\/$/, ""),
        },
        saved,
      },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
