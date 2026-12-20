import { auth } from "@/lib/auth";
import { extractChatListingMls } from "@/lib/chat/listing-url-preview";
import { isSyntheticDemoListing } from "@/lib/listings/demo/policy";
import { loadListingForDetailPage } from "@/lib/listings/load-listing-for-detail";
import { resolveListingEntitlementContextForRequest } from "@/lib/tenancy/listing-entitlement";
import { isHighOctaneDevelopmentListingMls } from "@/lib/tenancy/templates/high-octane-development-listings";

export const QUICK_INQUIRY_LISTING_UNAVAILABLE =
  "This listing isn’t available.";

export type QuickInquiryListingDecision =
  | { ok: true }
  | { ok: false; status: number; error: string };

export type QuickInquiryListingLoad = (
  mlsNumber: string,
  request: Request,
) => Promise<{ mlsNumber: string } | null>;

async function defaultRequireListingSession(): Promise<boolean> {
  const session = await auth();
  return Boolean(session?.user?.id);
}

async function defaultLoadAuthorizedListing(
  mlsNumber: string,
  request: Request,
): Promise<{ mlsNumber: string } | null> {
  const { entitlement } = await resolveListingEntitlementContextForRequest(
    request,
  );
  if (!entitlement.workspaceId?.trim()) return null;
  const listing = await loadListingForDetailPage(mlsNumber, {
    entitlement,
    entitlementFilteringEnabled: true,
  });
  if (!listing) return null;
  return { mlsNumber: listing.mlsNumber };
}

/**
 * Authorize a listing URL already present in the existing chat body.
 * Uses the same listing-page entitlement as the website. Chat-share preview
 * rules must not block a customer who can already open the listing.
 */
export async function decideQuickInquiryListingReference(input: {
  request: Request;
  body: string;
  requireSession?: () => Promise<boolean>;
  loadListing?: QuickInquiryListingLoad;
}): Promise<QuickInquiryListingDecision> {
  const listing = extractChatListingMls(input.body);
  if (!listing) return { ok: true };

  const mlsNumber = listing.mlsNumber;
  if (
    isSyntheticDemoListing({ mlsNumber }) ||
    isHighOctaneDevelopmentListingMls(mlsNumber)
  ) {
    return { ok: true };
  }

  const requireSession = input.requireSession ?? defaultRequireListingSession;
  if (!(await requireSession())) {
    return {
      ok: false,
      status: 401,
      error: QUICK_INQUIRY_LISTING_UNAVAILABLE,
    };
  }

  const loadListing = input.loadListing ?? defaultLoadAuthorizedListing;
  const authorized = await loadListing(mlsNumber, input.request);
  if (!authorized) {
    return {
      ok: false,
      status: 404,
      error: QUICK_INQUIRY_LISTING_UNAVAILABLE,
    };
  }
  return { ok: true };
}
