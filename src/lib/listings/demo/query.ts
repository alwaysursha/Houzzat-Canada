/**
 * In-memory queries over the shared demo catalog.
 * Callers must already have decided this workspace saved DEMO mode.
 */
import type { ListingCard, ListingSearchParams, ListingSearchResult } from "@/lib/listings/types";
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
      row.community.toLowerCase().includes(q),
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
