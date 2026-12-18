import { demoListingByNumber } from "@/lib/listings/demo/catalog";
import {
  demoInventoryAllowed,
  isSyntheticDemoListing,
  type ListingInventoryMode,
} from "@/lib/listings/demo/policy";

/**
 * Guest sign-in preview for a catalog demo property.
 * NONE and LIVE_MLS refuse it on the next check. Real MLS numbers stay on the
 * existing capture-intent path.
 */
export function syntheticDemoAuthPreviewAllowed(input: {
  mode: ListingInventoryMode;
  workspaceId: string;
  mlsNumber: string;
}): boolean {
  if (!demoInventoryAllowed(input)) return false;
  if (!isSyntheticDemoListing({ mlsNumber: input.mlsNumber })) return false;
  return demoListingByNumber(input.mlsNumber) != null;
}
