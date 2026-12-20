import { extractChatListingMls } from "@/lib/chat/listing-url-preview";
import { resolveChatListingUrlPreview } from "@/lib/chat/listing-url-preview-server";
import { isSyntheticDemoListing } from "@/lib/listings/demo/policy";
import { isHighOctaneDevelopmentListingMls } from "@/lib/tenancy/templates/high-octane-development-listings";

export const QUICK_INQUIRY_LISTING_UNAVAILABLE =
  "This listing isn’t available.";

export type QuickInquiryListingDecision =
  | { ok: true }
  | { ok: false; status: number; error: string };

/**
 * Resolve a listing URL already present in the existing chat body.
 * Server uses the current request entitlement. Client tenant/recipient are ignored.
 */
export async function decideQuickInquiryListingReference(input: {
  request: Request;
  body: string;
  resolvePreview?: typeof resolveChatListingUrlPreview;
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

  const resolvePreview = input.resolvePreview ?? resolveChatListingUrlPreview;
  const preview = await resolvePreview({
    request: input.request,
    mlsNumber,
    hostname: listing.hostname,
  });
  if (preview.ok) return { ok: true };
  return {
    ok: false,
    status: preview.reason === "UNAUTHORIZED" ? 401 : 404,
    error: QUICK_INQUIRY_LISTING_UNAVAILABLE,
  };
}
