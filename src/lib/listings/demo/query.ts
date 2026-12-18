/**
 * In-memory queries over the shared demo catalog.
 * Callers must already have decided this workspace saved DEMO mode.
 */
import { isOnMarketListingStatus } from "@/lib/listings/constants";
import { listingPath } from "@/lib/listings/listing-path";
import type {
  AutocompleteSuggestion,
  ListingCard,
  ListingSearchParams,
  ListingSearchResult,
} from "@/lib/listings/types";
import {
  DEMO_LISTING_CATALOG,
  demoListingByNumber,
  type DemoListingRecord,
} from "@/lib/listings/demo/catalog";

export type DemoHomeRails = {
  newListings: ListingCard[];
  openHouses: ListingCard[];
  sold: ListingCard[];
  forLease: ListingCard[];
  commercial: ListingCard[];
};

function card(row: DemoListingRecord): ListingCard {
  return {
    mlsNumber: row.mlsNumber,
    status: row.status,
    segment: row.segment,
    transactionType: row.transactionType,
    propertyType: row.propertyType,
    listPrice: row.listPrice,
    soldPrice: row.soldPrice,
    beds: row.beds,
    bedsLabel: String(row.beds),
    baths: row.baths,
    sqft: row.sqft,
    parkingSpaces: row.parkingSpaces,
    addressLine: row.addressLine,
    unitNumber: row.unitNumber,
    city: row.city,
    community: row.community,
    postalCode: row.postalCode,
    province: row.province,
    brokerageName: row.brokerageName,
    lat: row.lat,
    lng: row.lng,
    primaryImageUrl: row.imageUrls[0] ?? null,
    imageUrls: row.imageUrls,
    openHouses: row.openHouses.map((openHouse) => ({
      startsAt: openHouse.startsAt,
      endsAt: openHouse.endsAt,
    })),
    daysOnMarket: row.daysOnMarket,
    listedAt: row.listedAt,
    soldAt: row.soldAt,
    isMock: true,
    dataSource: row.dataSource,
    ownerTag: null,
  };
}

function cityAllowed(row: DemoListingRecord, cities: string[] | undefined): boolean {
  if (!cities || cities.length === 0) return true;
  const wanted = new Set(cities.map((city) => city.trim().toLowerCase()));
  return wanted.has(row.city.toLowerCase());
}

export function demoHomeRails(input?: { cities?: string[]; limit?: number }): DemoHomeRails {
  const limit = input?.limit ?? 12;
  const rows = DEMO_LISTING_CATALOG.filter((row) => cityAllowed(row, input?.cities));
  return {
    newListings: rows
      .filter((row) => row.status === "ACTIVE" && row.transactionType === "SALE" && row.segment === "RESIDENTIAL")
      .slice(0, limit)
      .map(card),
    openHouses: rows
      .filter((row) => row.openHouses.length > 0)
      .slice(0, limit)
      .map(card),
    sold: rows
      .filter((row) => row.status === "SOLD")
      .slice(0, limit)
      .map(card),
    forLease: rows
      .filter((row) => row.transactionType === "LEASE" && row.status === "ACTIVE")
      .slice(0, limit)
      .map(card),
    commercial: rows
      .filter((row) => row.segment === "COMMERCIAL")
      .slice(0, limit)
      .map(card),
  };
}

export function demoListingsNear(input: {
  lat: number;
  lng: number;
  limit?: number;
}): ListingCard[] {
  const limit = input.limit ?? 12;
  return [...DEMO_LISTING_CATALOG]
    .filter((row) => row.status === "ACTIVE")
    .map((row) => ({
      row,
      distance: (row.lat - input.lat) ** 2 + (row.lng - input.lng) ** 2,
    }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)
    .map((entry) => card(entry.row));
}

export function searchDemoListings(params: ListingSearchParams): ListingSearchResult {
  let rows = [...DEMO_LISTING_CATALOG];
  if (params.dataSource === "mls") {
    return { items: [], nextCursor: null, total: 0, provider: "mock" };
  }
  if (params.status && params.status !== "ALL") {
    rows = rows.filter((row) => row.status === params.status);
  }
  if (params.transactionType && params.transactionType !== "ALL") {
    rows = rows.filter((row) => row.transactionType === params.transactionType);
  }
  if (params.segment && params.segment !== "ALL") {
    rows = rows.filter((row) => row.segment === params.segment);
  }
  if (params.city) {
    const city = params.city.toLowerCase();
    rows = rows.filter((row) => row.city.toLowerCase() === city);
  }
  if (params.cities?.length) {
    rows = rows.filter((row) => cityAllowed(row, params.cities));
  }
  if (params.minPrice != null) rows = rows.filter((row) => row.listPrice >= params.minPrice!);
  if (params.maxPrice != null) rows = rows.filter((row) => row.listPrice <= params.maxPrice!);
  if (params.minBeds != null) rows = rows.filter((row) => row.beds >= params.minBeds!);
  if (params.minBaths != null) rows = rows.filter((row) => row.baths >= params.minBaths!);
  if (params.propertyType) rows = rows.filter((row) => row.propertyType === params.propertyType);
  if (params.openHouseOnly) rows = rows.filter((row) => row.openHouses.length > 0);
  if (params.west != null) rows = rows.filter((row) => row.lng >= params.west!);
  if (params.east != null) rows = rows.filter((row) => row.lng <= params.east!);
  if (params.south != null) rows = rows.filter((row) => row.lat >= params.south!);
  if (params.north != null) rows = rows.filter((row) => row.lat <= params.north!);
  if (params.q) {
    const q = params.q.toLowerCase();
    rows = rows.filter((row) =>
      row.mlsNumber.toLowerCase().includes(q) ||
      row.addressLine.toLowerCase().includes(q) ||
      row.city.toLowerCase().includes(q) ||
      row.community.toLowerCase().includes(q) ||
      row.postalCode.toLowerCase().includes(q) ||
      (row.unitNumber ?? "").toLowerCase().includes(q),
    );
  }
  const total = rows.length;
  const limit = params.limit ?? 40;
  return {
    items: rows.slice(0, limit).map(card),
    nextCursor: null,
    total,
    provider: "mock",
  };
}

function demoSuggestion(row: DemoListingRecord, q: string): AutocompleteSuggestion {
  const mlsMatch = row.mlsNumber.toLowerCase().includes(q);
  const street = [row.addressLine, row.unitNumber ? `Unit ${row.unitNumber}` : null]
    .filter(Boolean)
    .join(" ");
  return {
    type: mlsMatch && /^[a-z]?\d/i.test(q) ? "mls" : "listing",
    group: mlsMatch && /^[a-z]?\d/i.test(q) ? "mls" : "listings",
    label: `${street}, ${row.city}`,
    subtitle: `MLS® ${row.mlsNumber}`,
    mlsNumber: row.mlsNumber,
    city: row.city,
    community: row.community,
    province: row.province,
    postalCode: row.postalCode,
    unitNumber: row.unitNumber,
    lat: row.lat,
    lng: row.lng,
    href: listingPath({
      mlsNumber: row.mlsNumber,
      addressLine: row.addressLine,
      unitNumber: row.unitNumber,
      city: row.city,
    }),
    listPrice: row.listPrice,
    beds: row.beds,
    bedsLabel: String(row.beds),
    baths: row.baths,
    parkingSpaces: row.parkingSpaces,
    status: row.status,
    propertyType: row.propertyType,
    imageUrl: row.imageUrls[0] ?? null,
    transactionType: row.transactionType,
    brokerageName: row.brokerageName,
    listedAt: row.listedAt,
    daysOnMarket: row.daysOnMarket,
  };
}

/** Workspace demo autocomplete. Never reads or writes the live MLS Typesense collection. */
export function autocompleteDemoListings(
  query: string,
  options?: { empty?: boolean; transactionType?: "SALE" | "LEASE" },
): AutocompleteSuggestion[] {
  const q = query.trim().toLowerCase();
  let rows = [...DEMO_LISTING_CATALOG];
  if (options?.transactionType) {
    rows = rows.filter((row) => row.transactionType === options.transactionType);
  }
  if (options?.empty || q.length < 1) {
    return rows
      .filter((row) => row.status === "ACTIVE")
      .slice(0, 6)
      .map((row) => demoSuggestion(row, q));
  }
  rows = rows.filter((row) =>
    row.mlsNumber.toLowerCase().includes(q) ||
    row.addressLine.toLowerCase().includes(q) ||
    row.city.toLowerCase().includes(q) ||
    row.community.toLowerCase().includes(q) ||
    row.postalCode.toLowerCase().includes(q) ||
    (row.unitNumber ?? "").toLowerCase().includes(q),
  );
  const exactMls = rows.filter((row) => row.mlsNumber.toLowerCase() === q);
  const rest = rows.filter((row) => row.mlsNumber.toLowerCase() !== q);
  rest.sort((a, b) => {
    const score = (row: DemoListingRecord) => {
      const address = row.addressLine.toLowerCase();
      if (address === q || `${address}, ${row.city.toLowerCase()}` === q) return 0;
      if (address.startsWith(q) || address.includes(` ${q}`) || address.includes(q)) {
        return 1;
      }
      return 2;
    };
    const byMatch = score(a) - score(b);
    if (byMatch !== 0) return byMatch;
    const aOn = isOnMarketListingStatus(a.status) ? 0 : 1;
    const bOn = isOnMarketListingStatus(b.status) ? 0 : 1;
    if (aOn !== bOn) return aOn - bOn;
    return Date.parse(b.listedAt) - Date.parse(a.listedAt);
  });
  const listingHits = [...exactMls, ...rest].slice(0, 7).map((row) => demoSuggestion(row, q));
  const cities = [...new Set(rows.map((row) => row.city))]
    .filter((city) => city.toLowerCase().includes(q))
    .slice(0, 3)
    .map((city) => {
      const match = rows.find((row) => row.city === city);
      return {
        type: "city" as const,
        group: "cities" as const,
        label: city,
        subtitle: "City · ON",
        city,
        province: "ON",
        lat: match?.lat,
        lng: match?.lng,
        href: `/search?transactionType=ALL&city=${encodeURIComponent(city)}&q=${encodeURIComponent(city)}`,
      };
    });
  return [...listingHits, ...cities];
}

export function relatedDemoListings(input: {
  mlsNumber: string;
  mode: "same-area" | "same-features";
  tab: "for-sale" | "sold";
  limit: number;
}): ListingCard[] {
  const subject = demoListingByNumber(input.mlsNumber);
  if (!subject) return [];
  const rows = DEMO_LISTING_CATALOG.filter((row) => {
    if (row.mlsNumber === subject.mlsNumber) return false;
    if (input.tab === "sold") return row.status === "SOLD" || row.status === "SOLD_CONDITIONAL";
    return row.status === "ACTIVE";
  }).filter((row) => {
    if (input.mode === "same-features") {
      return (
        row.propertyType === subject.propertyType &&
        row.transactionType === subject.transactionType &&
        Math.abs(row.beds - subject.beds) <= 1
      );
    }
    return row.city === subject.city;
  });
  return rows.slice(0, input.limit).map(card);
}

export function demoRecord(mlsNumber: string): DemoListingRecord | null {
  return demoListingByNumber(mlsNumber);
}
