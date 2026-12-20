import { extractChatListingMls } from "@/lib/chat/listing-url-preview";
import { readWorkspaceListingInventoryMode } from "@/lib/listings/demo/access";
import {
  demoInventoryAllowed,
  isSyntheticDemoListing,
  type ListingInventoryMode,
} from "@/lib/listings/demo/policy";
import { isHighOctaneDevelopmentListingMls } from "@/lib/tenancy/templates/high-octane-development-listings";

export const DEMO_LISTING_CHAT_INQUIRY_ERROR =
  "This demonstration property does not accept inquiries.";

export type DemoChatInquiryDecision =
  | { refuse: false }
  | { refuse: true; status: number; error: string };

/**
 * Per-request demo / synthetic listing write block for customer chat.
 * Reads the workspace saved inventory mode. Never writes a message or lead.
 */
export async function decideDemoListingChatInquiry(input: {
  body: string;
  workspaceId: string;
  readMode?: (workspaceId: string) => Promise<ListingInventoryMode>;
}): Promise<DemoChatInquiryDecision> {
  const listing = extractChatListingMls(input.body);
  if (!listing) return { refuse: false };

  const mlsNumber = listing.mlsNumber;
  const synthetic =
    isSyntheticDemoListing({ mlsNumber }) ||
    isHighOctaneDevelopmentListingMls(mlsNumber);
  if (!synthetic) return { refuse: false };

  const readMode = input.readMode ?? readWorkspaceListingInventoryMode;
  const mode = await readMode(input.workspaceId);
  const demoVisible = demoInventoryAllowed({
    mode,
    workspaceId: input.workspaceId,
  });

  switch (mode) {
    case "DEMO":
      return {
        refuse: true,
        status: demoVisible ? 400 : 404,
        error: demoVisible
          ? DEMO_LISTING_CHAT_INQUIRY_ERROR
          : "Listing not found.",
      };
    case "NONE":
    case "LIVE_MLS":
      return {
        refuse: true,
        status: 404,
        error: "Listing not found.",
      };
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}
