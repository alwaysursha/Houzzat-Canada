import type {
  ListingStatus,
  ListingTransactionType,
} from "@prisma/client";
import type { InquiryKind } from "@/lib/listings/quick-questions";

function isListingStatus(value: string): value is ListingStatus {
  switch (value) {
    case "ACTIVE":
    case "SOLD_CONDITIONAL":
    case "SOLD":
    case "LEASED":
    case "SUSPENDED":
    case "EXPIRED":
    case "TERMINATED":
      return true;
    default:
      return false;
  }
}

/**
 * Map the permitted listing payload to suggested-question kind.
 * Restricted or unknown payloads use the neutral fallback.
 */
export function inquiryKindFromListing(input: {
  status?: ListingStatus | string | null;
  transactionType?: ListingTransactionType | string | null;
  detailsLocked?: boolean;
}): InquiryKind {
  if (input.detailsLocked) return "unknown";
  const status = input.status;
  if (!status || !isListingStatus(status)) return "unknown";
  switch (status) {
    case "ACTIVE":
      return input.transactionType === "LEASE" ? "lease" : "sale";
    case "SOLD_CONDITIONAL":
      return "conditional";
    case "SOLD":
      return input.transactionType === "LEASE" ? "leased" : "sold";
    case "LEASED":
      return "leased";
    case "SUSPENDED":
    case "EXPIRED":
    case "TERMINATED":
      return "off-market";
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}
