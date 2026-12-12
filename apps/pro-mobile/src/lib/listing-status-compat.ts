export type SearchTransaction = "SALE" | "LEASE";
export type SearchListingStatus =
  | "ACTIVE"
  | "SOLD"
  | "LEASED"
  | "SOLD_CONDITIONAL";

export type StatusTag = {
  key: "for_sale" | "sold" | "sold_conditional" | "for_lease" | "leased";
  label: string;
  transactionType: SearchTransaction;
  listingStatus: SearchListingStatus;
};

export const STATUS_TAGS: readonly StatusTag[] = [
  { key: "for_sale", label: "For Sale", transactionType: "SALE", listingStatus: "ACTIVE" },
  { key: "sold", label: "Sold", transactionType: "SALE", listingStatus: "SOLD" },
  { key: "sold_conditional", label: "Sold Conditional", transactionType: "SALE", listingStatus: "SOLD_CONDITIONAL" },
  { key: "for_lease", label: "For Lease", transactionType: "LEASE", listingStatus: "ACTIVE" },
  { key: "leased", label: "Leased", transactionType: "LEASE", listingStatus: "LEASED" },
];

export function statusTagEnabled(
  transactionType: SearchTransaction,
  tag: StatusTag,
): boolean {
  return tag.transactionType === transactionType;
}

export function statusTagSelected(
  transactionType: SearchTransaction,
  listingStatus: SearchListingStatus,
  tag: StatusTag,
): boolean {
  return (
    tag.transactionType === transactionType &&
    tag.listingStatus === listingStatus
  );
}

/** Keep the current status when it still belongs to the transaction. */
export function statusForTransaction(
  transactionType: SearchTransaction,
  listingStatus: SearchListingStatus,
): SearchListingStatus {
  if (transactionType === "LEASE") {
    return listingStatus === "LEASED" ? "LEASED" : "ACTIVE";
  }
  if (
    listingStatus === "SOLD" ||
    listingStatus === "SOLD_CONDITIONAL" ||
    listingStatus === "ACTIVE"
  ) {
    return listingStatus;
  }
  return "ACTIVE";
}
