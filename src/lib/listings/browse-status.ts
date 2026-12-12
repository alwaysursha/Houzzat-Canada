import type { ListingStatus } from "@prisma/client";
import { ON_MARKET_LISTING_STATUSES } from "@/lib/listings/constants";

const CLOSED_STATUSES = ["SOLD", "LEASED", "SOLD_CONDITIONAL"] as const;

export function browseStatusesForSearch(input: {
  status: string | null | undefined;
  transactionType: "SALE" | "LEASE" | null | undefined;
}): ListingStatus[] {
  if (input.status === "SOLD") return ["SOLD"];
  if (input.status === "LEASED") return ["LEASED"];
  if (input.status === "SOLD_CONDITIONAL") return ["SOLD_CONDITIONAL"];
  if (input.status === "SUSPENDED") return ["SUSPENDED"];
  if (input.status === "EXPIRED") return ["EXPIRED"];
  if (input.status === "TERMINATED") return ["TERMINATED"];
  if (input.transactionType === "LEASE") return ["ACTIVE"];
  return [...ON_MARKET_LISTING_STATUSES];
}

/** Sale and lease statuses stay on their own transaction. ACTIVE is shared. */
export function searchStatusCompatibleWithTransaction(
  transactionType: "SALE" | "LEASE" | null | undefined,
  status: string | null | undefined,
): boolean {
  if (!status || status === "ACTIVE" || status === "ALL") return true;
  if (transactionType === "LEASE") {
    return status === "LEASED" || status === "ACTIVE";
  }
  if (transactionType === "SALE") {
    return (
      status === "SOLD" ||
      status === "SOLD_CONDITIONAL" ||
      status === "ACTIVE" ||
      status === "SUSPENDED" ||
      status === "EXPIRED" ||
      status === "TERMINATED"
    );
  }
  return true;
}

export function isClosedBrowseStatus(status: string | null | undefined): boolean {
  return (CLOSED_STATUSES as readonly string[]).includes(status ?? "");
}
