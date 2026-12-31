import type {
  AgentListingStatus,
  AgentListingTransactionType,
} from "@/lib/agent/properties/types";

export type AgentStatusTag = {
  key: "for_sale" | "sold" | "sold_conditional" | "for_lease" | "leased";
  label: string;
  transactionType: AgentListingTransactionType;
  listingStatus: AgentListingStatus;
};

export const AGENT_STATUS_TAGS: readonly AgentStatusTag[] = [
  {
    key: "for_sale",
    label: "For Sale",
    transactionType: "SALE",
    listingStatus: "ACTIVE",
  },
  { key: "sold", label: "Sold", transactionType: "SALE", listingStatus: "SOLD" },
  {
    key: "sold_conditional",
    label: "Sold Conditional",
    transactionType: "SALE",
    listingStatus: "SOLD_CONDITIONAL",
  },
  {
    key: "for_lease",
    label: "For Lease",
    transactionType: "LEASE",
    listingStatus: "ACTIVE",
  },
  {
    key: "leased",
    label: "Leased",
    transactionType: "LEASE",
    listingStatus: "LEASED",
  },
];

export function statusTagEnabled(
  transactionType: AgentListingTransactionType,
  tag: AgentStatusTag,
): boolean {
  return tag.transactionType === transactionType;
}

export function statusTagSelected(
  transactionType: AgentListingTransactionType,
  listingStatus: AgentListingStatus,
  tag: AgentStatusTag,
): boolean {
  return (
    tag.transactionType === transactionType && tag.listingStatus === listingStatus
  );
}

export function statusForTransaction(
  transactionType: AgentListingTransactionType,
  listingStatus: AgentListingStatus,
): AgentListingStatus {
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
