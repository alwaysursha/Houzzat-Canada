export type AgentListingTransactionType = "SALE" | "LEASE";
export type AgentListingSort = "newest" | "price_asc" | "price_desc";
export type AgentListingStatus =
  | "ACTIVE"
  | "SOLD"
  | "LEASED"
  | "SOLD_CONDITIONAL";

export type AgentListingCard = {
  mlsNumber: string;
  status: string;
  transactionType: AgentListingTransactionType | string;
  propertyType: string;
  listPrice: number;
  soldPrice: number | null;
  beds: number;
  bedsLabel?: string | null;
  baths: number;
  sqft: number | null;
  addressLine: string;
  unitNumber: string | null;
  city: string;
  community: string | null;
  primaryImageUrl: string | null;
  daysOnMarket: number;
  listedAt: string;
  soldAt: string | null;
  lat?: number | null;
  lng?: number | null;
  updatedAtMls?: string | null;
  timingLabel?: string;
  brokerageName?: string | null;
};

export type AgentPropertyFactRow = { label: string; value: string };
export type AgentPropertyFactSection = {
  id: string;
  title: string;
  rows: AgentPropertyFactRow[];
};

export type AgentPropertyDetail = {
  mlsNumber: string;
  listingId: string;
  status: string;
  transactionType: string;
  segment: string | null;
  propertyType: string;
  propertyTypeLabel: string;
  statusLabel: string;
  listPrice: number;
  soldPrice: number | null;
  priceLabel: string;
  addressLine: string;
  unitNumber: string | null;
  city: string;
  community: string | null;
  province: string | null;
  postalCode: string | null;
  beds: number;
  baths: number;
  bedsLabel: string | null;
  sqftLabel: string | null;
  parkingSpaces: number;
  daysOnMarket: number;
  timingLabel: string;
  listedAt: string;
  soldAt: string | null;
  description: string;
  brokerageName: string | null;
  brokeragePhone: string | null;
  agentName: string | null;
  agentCellPhone: string | null;
  taxes: number | null;
  maintenanceFee: number | null;
  yearBuilt: number | null;
  lat: number;
  lng: number;
  imageUrls: string[];
  primaryImageUrl: string | null;
  openHouses: { startsAt: string; endsAt: string }[];
  featureSections: AgentPropertyFactSection[];
  mlsDisclaimer: string;
  shareUrl?: string | null;
  publicOrigin?: string | null;
};

export type AgentPropertySearchFilters = {
  transactionType: AgentListingTransactionType;
  sort: AgentListingSort;
  minPrice: string;
  maxPrice: string;
  minBeds: string;
  minBaths: string;
  openHouseOnly: boolean;
  propertyTypes: string[];
  listingStatus: AgentListingStatus;
};

export const DEFAULT_AGENT_PROPERTY_FILTERS: AgentPropertySearchFilters = {
  transactionType: "SALE",
  sort: "newest",
  minPrice: "",
  maxPrice: "",
  minBeds: "",
  minBaths: "",
  openHouseOnly: false,
  propertyTypes: [],
  listingStatus: "ACTIVE",
};

export const AGENT_PROPERTY_TYPE_OPTIONS = [
  { key: "DETACHED", label: "Detached" },
  { key: "SEMI_DETACHED", label: "Semi" },
  { key: "TOWNHOUSE", label: "Townhouse" },
  { key: "CONDO_APT", label: "Condo Apt" },
  { key: "CONDO_TOWNHOUSE", label: "Condo TH" },
  { key: "MULTIPLEX", label: "Multiplex" },
  { key: "VACANT_LAND", label: "Land" },
] as const;

export const MAX_AGENT_SHORTLIST_SIZE = 24;
export const AGENT_LISTING_IMAGE_LIMIT = 12;

export type AgentPropertyLeadOption = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
};
