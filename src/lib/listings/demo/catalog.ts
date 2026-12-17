/**
 * Shared demonstration inventory.
 * These records are not MLS listings, are not written to the Listing table,
 * and are not indexed by Typesense or the PropTx sync.
 */
import type {
  ListingSegment,
  ListingStatus,
  ListingTransactionType,
  PropertyType,
} from "@prisma/client";
import { demoPhotoSet } from "@/lib/listings/demo/photos";

export const DEMO_LISTING_DATA_SOURCE = "demo" as const;
export const DEMO_MLS_PREFIX = "DEMO-";

const CITIES = [
  { city: "Mississauga", community: "Port Credit", lat: 43.55, lng: -79.58, postal: "L5H 1A1" },
  { city: "Brampton", community: "Downtown Brampton", lat: 43.68, lng: -79.76, postal: "L6Y 1A1" },
  { city: "Milton", community: "Old Milton", lat: 43.52, lng: -79.88, postal: "L9T 1A1" },
  { city: "Oakville", community: "Bronte", lat: 43.39, lng: -79.71, postal: "L6J 1A1" },
  { city: "Burlington", community: "Aldershot", lat: 43.31, lng: -79.85, postal: "L7S 1A1" },
  { city: "Kitchener", community: "Victoria Park", lat: 43.45, lng: -80.49, postal: "N2G 1A1" },
  { city: "Cambridge", community: "Galt", lat: 43.36, lng: -80.31, postal: "N1R 1A1" },
  { city: "Toronto", community: "Leslieville", lat: 43.66, lng: -79.33, postal: "M4M 1A1" },
] as const;

const STREETS = [
  "Mapleview Drive",
  "Harbour Street",
  "Cedar Ridge Road",
  "Lakeshore Boulevard",
  "Queen Street",
  "King Street",
  "Garden Avenue",
  "Riverbend Crescent",
] as const;

const RESIDENTIAL_TYPES: PropertyType[] = [
  "DETACHED",
  "SEMI_DETACHED",
  "TOWNHOUSE",
  "CONDO_APT",
  "CONDO_TOWNHOUSE",
];

const COMMERCIAL_TYPES: PropertyType[] = ["OFFICE", "RETAIL", "INDUSTRIAL", "MIXED_USE", "OTHER"];

export type DemoOpenHouse = {
  startsAt: string;
  endsAt: string;
  notes: string;
};

export type DemoHistoryEvent = {
  event: string;
  price: number | null;
  originalPrice: number | null;
  contractDate: string;
  visibility: "public" | "restricted";
  note: string;
};

export type DemoListingRecord = {
  mlsNumber: string;
  status: ListingStatus;
  segment: ListingSegment;
  transactionType: ListingTransactionType;
  propertyType: PropertyType;
  listPrice: number;
  soldPrice: number | null;
  beds: number;
  baths: number;
  sqft: number;
  parkingSpaces: number;
  yearBuilt: number;
  taxes: number;
  addressLine: string;
  unitNumber: string | null;
  city: string;
  community: string;
  postalCode: string;
  province: "ON";
  lat: number;
  lng: number;
  description: string;
  brokerageName: string;
  listedAt: string;
  soldAt: string | null;
  daysOnMarket: number;
  imageUrls: string[];
  openHouses: DemoOpenHouse[];
  history: DemoHistoryEvent[];
  dataSource: typeof DEMO_LISTING_DATA_SOURCE;
  isMock: true;
};

type Slot = {
  status: ListingStatus;
  segment: ListingSegment;
  transactionType: ListingTransactionType;
  commercial: boolean;
};

function slots(): Slot[] {
  const rows: Slot[] = [];
  for (let i = 0; i < 40; i += 1) {
    rows.push({ status: "ACTIVE", segment: "RESIDENTIAL", transactionType: "SALE", commercial: false });
  }
  for (let i = 0; i < 25; i += 1) {
    rows.push({ status: "SOLD", segment: "RESIDENTIAL", transactionType: "SALE", commercial: false });
  }
  for (let i = 0; i < 10; i += 1) {
    rows.push({
      status: "SOLD_CONDITIONAL",
      segment: "RESIDENTIAL",
      transactionType: "SALE",
      commercial: false,
    });
  }
  for (let i = 0; i < 20; i += 1) {
    rows.push({ status: "ACTIVE", segment: "RESIDENTIAL", transactionType: "LEASE", commercial: false });
  }
  for (let i = 0; i < 5; i += 1) {
    rows.push({ status: "ACTIVE", segment: "COMMERCIAL", transactionType: "SALE", commercial: true });
  }
  return rows;
}

function upcomingSaturday(index: number): { startsAt: string; endsAt: string } {
  const now = new Date("2026-12-19T15:00:00.000Z");
  const start = new Date(now.getTime() + index * 7 * 24 * 60 * 60 * 1000);
  const end = new Date(start.getTime() + 3 * 60 * 60 * 1000);
  return { startsAt: start.toISOString(), endsAt: end.toISOString() };
}

function buildOne(slot: Slot, index: number, openHouseIndex: number | null): DemoListingRecord {
  const place = CITIES[index % CITIES.length]!;
  const streetNo = 100 + index;
  const street = STREETS[index % STREETS.length]!;
  const mlsNumber = `${DEMO_MLS_PREFIX}${String(index + 1).padStart(3, "0")}`;
  const beds = slot.commercial ? 0 : 2 + (index % 4);
  const baths = slot.commercial ? 1 : 1 + (index % 3);
  const sqft = slot.commercial ? 1800 + index * 40 : 900 + (index % 12) * 120;
  const listPrice = slot.transactionType === "LEASE"
    ? 2200 + (index % 10) * 150
    : slot.commercial
      ? 890000 + index * 25000
      : 649000 + (index % 20) * 27500;
  const sold = slot.status === "SOLD" || slot.status === "SOLD_CONDITIONAL";
  const soldPrice = slot.status === "SOLD" ? listPrice - 15000 : slot.status === "SOLD_CONDITIONAL" ? listPrice : null;
  const listedAt = new Date(Date.UTC(2026, 8, 1 + (index % 20))).toISOString();
  const soldAt = sold ? new Date(Date.UTC(2026, 10, 1 + (index % 15))).toISOString() : null;
  const propertyType = slot.commercial
    ? COMMERCIAL_TYPES[index % COMMERCIAL_TYPES.length]!
    : RESIDENTIAL_TYPES[index % RESIDENTIAL_TYPES.length]!;
  const photos = demoPhotoSet(propertyType, index);
  const openHouses = openHouseIndex == null ? [] : [{
    ...upcomingSaturday(openHouseIndex),
    notes: "Demonstration open house. Not a real showing.",
  }];
  return {
    mlsNumber,
    status: slot.status,
    segment: slot.segment,
    transactionType: slot.transactionType,
    propertyType,
    listPrice,
    soldPrice,
    beds,
    baths,
    sqft,
    parkingSpaces: 1 + (index % 3),
    yearBuilt: 1988 + (index % 30),
    taxes: slot.transactionType === "LEASE" ? 0 : 4200 + (index % 8) * 250,
    addressLine: `${streetNo} ${street}`,
    unitNumber: propertyType === "CONDO_APT" || index % 5 === 0 ? String(100 + (index % 20)) : null,
    city: place.city,
    community: place.community,
    postalCode: place.postal,
    province: "ON",
    lat: place.lat + (index % 5) * 0.004,
    lng: place.lng + (index % 5) * 0.004,
    description: `Demonstration listing ${mlsNumber}. This is a synthetic HouzzatPRO sample for preview sessions. It is not a real property and it is not an MLS listing.`,
    brokerageName: "HouzzatPRO Demonstration Inventory",
    listedAt,
    soldAt,
    daysOnMarket: 12 + (index % 40),
    imageUrls: photos,
    openHouses,
    history: [
      {
        event: "Listed",
        price: listPrice,
        originalPrice: null,
        contractDate: listedAt,
        visibility: "public",
        note: "Demonstration history. Not an MLS record.",
      },
      ...(soldAt
        ? [{
            event: slot.status === "SOLD" ? "Sold" : "Sold conditional",
            price: soldPrice,
            originalPrice: listPrice,
            contractDate: soldAt,
            visibility: "restricted" as const,
            note: "Demonstration closing record. Not an MLS record.",
          }]
        : []),
    ],
    dataSource: DEMO_LISTING_DATA_SOURCE,
    isMock: true,
  };
}

function buildCatalog(): readonly DemoListingRecord[] {
  const plan = slots();
  let openHousesAssigned = 0;
  return plan.map((slot, index) => {
    const active = slot.status === "ACTIVE";
    const giveOpenHouse = active && openHousesAssigned < 15;
    const record = buildOne(slot, index, giveOpenHouse ? openHousesAssigned : null);
    if (giveOpenHouse) openHousesAssigned += 1;
    return record;
  });
}

export const DEMO_LISTING_CATALOG: readonly DemoListingRecord[] = buildCatalog();

export function demoListingByNumber(mlsNumber: string): DemoListingRecord | null {
  const key = mlsNumber.trim().toUpperCase();
  return DEMO_LISTING_CATALOG.find((row) => row.mlsNumber === key) ?? null;
}
