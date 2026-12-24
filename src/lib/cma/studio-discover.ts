/**
 * Address-first CMA subject discovery.
 * Reads MLS inventory and the existing address directory. Never writes listings.
 */

import { geocodeAddress } from "@/lib/geo/geocode";
import { photonAddressAutocomplete } from "@/lib/geo/photon-autocomplete";
import { listingPhotoSrc } from "@/lib/listings/photo-src";
import { prisma } from "@/lib/prisma";
import { excludeStagingSnapshotWhere } from "@/lib/tenancy/templates/high-octane-staging-snapshot";
import { STUDIO_PROPERTY_TYPES, type StudioPropertyType } from "@/lib/cma/studio-subject";
import { cmaStatusAllowed, resolveCmaMlsAccess } from "@/lib/cma/mls-access";

const STATUS_RANK: Record<string, number> = {
  ACTIVE: 0,
  SOLD_CONDITIONAL: 1,
  SOLD: 2,
  EXPIRED: 3,
  TERMINATED: 4,
};

export type DiscoveryLocation = {
  quality: "mls" | "street" | "unresolved";
  note: string;
};

export type DiscoveryHistory = {
  mlsNumber: string;
  status: string;
  listPrice: number | null;
  soldPrice: number | null;
  listedAt: string | null;
  soldAt: string | null;
  cycle: "current" | "earlier";
};

export type DiscoveryCandidate = {
  mlsNumber: string;
  addressLine: string;
  unitNumber: string | null;
  city: string;
  status: string;
  propertyType: string;
};

export type DiscoveryField = {
  label: string;
  value: string | null;
  source: "current" | "historical" | "unknown";
  detail: string | null;
};

export type DiscoveredSubject = {
  origin: "MLS" | "HISTORICAL" | "MANUAL";
  mlsNumber: string | null;
  addressLine: string;
  unitNumber: string | null;
  city: string;
  province: string | null;
  postalCode: string | null;
  community: string | null;
  propertyType: StudioPropertyType | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  yearBuilt: number | null;
  parkingSpaces: number | null;
  garageType: string | null;
  lotSizeArea: string | null;
  lat: number | null;
  lng: number | null;
  location: DiscoveryLocation;
  photos: string[];
  history: DiscoveryHistory[];
  fields: DiscoveryField[];
  missingEssential: Array<"propertyType" | "location">;
};

export type DiscoveryResult = {
  subject: DiscoveredSubject | null;
  candidates: DiscoveryCandidate[];
  ambiguous: boolean;
};

export type DiscoveryRow = {
  id: string;
  mlsNumber: string;
  addressLine: string;
  unitNumber: string | null;
  city: string;
  province: string | null;
  postalCode: string | null;
  community: string | null;
  status: string;
  propertyType: string;
  beds: number;
  baths: number;
  sqft: number | null;
  yearBuilt: number | null;
  parkingSpaces: number | null;
  lat: number;
  lng: number;
  listPrice: number | null;
  soldPrice: number | null;
  listedAt: Date | null;
  soldAt: Date | null;
  facts: unknown;
};

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[.,#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function civicOf(value: string): string | null {
  const match = normalize(value).match(/^(\d+[a-z]?)\b/);
  return match?.[1] ?? null;
}

const STREET_WORDS = new Set([
  "road",
  "street",
  "avenue",
  "trail",
  "court",
  "crescent",
  "drive",
  "lane",
  "boulevard",
  "way",
  "place",
  "terrace",
  "circle",
]);

function unitOf(value: string): string | null {
  const matches = value.matchAll(/(?:unit|apt|suite|#)\s*([a-z0-9-]+)/gi);
  for (const match of matches) {
    const token = match[1]?.toLowerCase();
    if (token && !STREET_WORDS.has(token)) return token;
  }
  return null;
}

function streetTokens(value: string): string[] {
  const street = value.split(",")[0] ?? value;
  const unit = unitOf(street);
  const withoutUnit = unit
    ? street.replace(new RegExp(`(?:unit|apt|suite|#)\\s*${unit}\\b`, "i"), " ")
    : street;
  return normalize(withoutUnit)
    .replace(/^(?:\d+[a-z]?)\b/, "")
    .split(" ")
    .filter((token) => token.length >= 3 && token !== "the");
}

function cityHint(value: string): string | null {
  const parts = value.split(",").map((part) => part.trim()).filter(Boolean);
  return parts.length > 1 ? normalize(parts[1] ?? "") : null;
}

function recency(row: DiscoveryRow): number {
  return row.soldAt?.getTime() ?? row.listedAt?.getTime() ?? 0;
}

function betterRow(left: DiscoveryRow, right: DiscoveryRow): DiscoveryRow {
  const leftRank = STATUS_RANK[left.status] ?? 9;
  const rightRank = STATUS_RANK[right.status] ?? 9;
  if (leftRank !== rightRank) return leftRank < rightRank ? left : right;
  return recency(left) >= recency(right) ? left : right;
}

export function selectDiscoveryRows(query: string, rows: DiscoveryRow[]): {
  ambiguous: boolean;
  subject: DiscoveryRow | null;
  history: DiscoveryRow[];
  candidates: DiscoveryRow[];
} {
  const direct = rows.find(
    (row) => row.mlsNumber.toLowerCase() === query.trim().toLowerCase(),
  );
  if (direct) {
    const sameUnit = rows.filter(
      (row) =>
        civicOf(row.addressLine) === civicOf(direct.addressLine) &&
        normalize(row.city) === normalize(direct.city) &&
        (row.unitNumber ?? "").toLowerCase() === (direct.unitNumber ?? "").toLowerCase(),
    );
    return {
      ambiguous: false,
      subject: direct,
      history: sameUnit.length > 0 ? sameUnit : [direct],
      candidates: [],
    };
  }

  const civic = civicOf(query);
  const tokens = streetTokens(query);
  const city = cityHint(query);
  const unit = unitOf(query);
  if (!civic || tokens.length === 0) {
    return { ambiguous: false, subject: null, history: [], candidates: [] };
  }

  const matched = rows.filter((row) => {
    const address = normalize(row.addressLine);
    if (civicOf(row.addressLine) !== civic) return false;
    if (!tokens.every((token) => address.includes(token))) return false;
    if (city && !normalize(row.city).includes(city) && !address.includes(city)) return false;
    if (unit && (row.unitNumber ?? "").toLowerCase() !== unit) return false;
    return true;
  });
  if (matched.length === 0) {
    return { ambiguous: false, subject: null, history: [], candidates: [] };
  }

  const groups = new Map<string, DiscoveryRow[]>();
  for (const row of matched) {
    const key = (row.unitNumber ?? "").trim().toLowerCase();
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  if (!unit && groups.size > 1) {
    const candidates = [...groups.values()].map((group) =>
      group.reduce((best, row) => betterRow(best, row)),
    );
    return { ambiguous: true, subject: null, history: [], candidates };
  }

  const history = [...groups.values()][0] ?? matched;
  const subject = history.reduce((best, row) => betterRow(best, row));
  return { ambiguous: false, subject, history, candidates: [] };
}

function textFact(facts: unknown, key: "garageType"): string | null {
  if (!facts || typeof facts !== "object") return null;
  const value = (facts as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function lotFact(facts: unknown): string | null {
  if (!facts || typeof facts !== "object") return null;
  const record = facts as Record<string, unknown>;
  const area = record.lotSizeArea;
  const units = record.lotSizeUnits;
  if (typeof area === "number" && Number.isFinite(area)) {
    return typeof units === "string" && units.trim()
      ? `${area} ${units.trim()}`
      : String(area);
  }
  return null;
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function propertyTypeOrNull(value: string): StudioPropertyType | null {
  return STUDIO_PROPERTY_TYPES.includes(value as StudioPropertyType)
    ? (value as StudioPropertyType)
    : null;
}

function field(
  label: string,
  value: string | null,
  source: DiscoveryField["source"],
  detail: string | null = null,
): DiscoveryField {
  return {
    label,
    value,
    source: value ? source : "unknown",
    detail: value ? detail : null,
  };
}

function earlierValue<T>(
  current: DiscoveryRow,
  history: DiscoveryRow[],
  read: (row: DiscoveryRow) => T | null,
): { value: T; mlsNumber: string } | null {
  const earlier = history
    .filter((row) => row.id !== current.id)
    .sort((left, right) => recency(right) - recency(left));
  for (const row of earlier) {
    const value = read(row);
    if (value != null && value !== "") return { value, mlsNumber: row.mlsNumber };
  }
  return null;
}

function attributedText(
  current: string | null,
  earlier: { value: string; mlsNumber: string } | null,
): { value: string | null; source: DiscoveryField["source"]; detail: string | null } {
  if (current) return { value: current, source: "current", detail: "Current MLS record" };
  if (earlier) {
    return {
      value: earlier.value,
      source: "historical",
      detail: `Earlier MLS record ${earlier.mlsNumber}`,
    };
  }
  return { value: null, source: "unknown", detail: null };
}

function subjectFromRow(
  row: DiscoveryRow,
  history: DiscoveryRow[],
  photos: string[],
): DiscoveredSubject {
  const propertyType = propertyTypeOrNull(row.propertyType);
  const currentGarage = textFact(row.facts, "garageType");
  const currentLot = lotFact(row.facts);
  const garage = attributedText(
    currentGarage,
    earlierValue(row, history, (item) => textFact(item.facts, "garageType")),
  );
  const lot = attributedText(
    currentLot,
    earlierValue(row, history, (item) => lotFact(item.facts)),
  );
  const sqftEarlier = row.sqft == null ? earlierValue(row, history, (item) => item.sqft) : null;
  const yearEarlier = row.yearBuilt == null ? earlierValue(row, history, (item) => item.yearBuilt) : null;
  const community = attributedText(
    row.community,
    earlierValue(row, history, (item) => item.community),
  );
  const sqft = row.sqft ?? sqftEarlier?.value ?? null;
  const yearBuilt = row.yearBuilt ?? yearEarlier?.value ?? null;
  const location: DiscoveryLocation = {
    quality: "mls",
    note: "Location comes from the current MLS record for this property. It was not typed, and it was not taken from a different address.",
  };
  const missingEssential: DiscoveredSubject["missingEssential"] = [];
  if (!propertyType) missingEssential.push("propertyType");
  const sqftField = attributedText(
    row.sqft == null ? null : `${row.sqft} sqft`,
    sqftEarlier ? { value: `${sqftEarlier.value} sqft`, mlsNumber: sqftEarlier.mlsNumber } : null,
  );
  const yearField = attributedText(
    row.yearBuilt == null ? null : String(row.yearBuilt),
    yearEarlier ? { value: String(yearEarlier.value), mlsNumber: yearEarlier.mlsNumber } : null,
  );
  return {
    origin: row.status === "ACTIVE" ? "MLS" : "HISTORICAL",
    mlsNumber: row.mlsNumber,
    addressLine: row.addressLine,
    unitNumber: row.unitNumber,
    city: row.city,
    province: row.province,
    postalCode: row.postalCode,
    community: community.value,
    propertyType,
    beds: Number.isFinite(row.beds) ? row.beds : null,
    baths: Number.isFinite(row.baths) ? row.baths : null,
    sqft,
    yearBuilt,
    parkingSpaces: row.parkingSpaces,
    garageType: garage.value,
    lotSizeArea: lot.value,
    lat: row.lat,
    lng: row.lng,
    location,
    photos,
    history: history
      .slice()
      .sort((left, right) => recency(right) - recency(left))
      .map((item) => ({
        mlsNumber: item.mlsNumber,
        status: item.status,
        listPrice: item.listPrice,
        soldPrice: item.soldPrice,
        listedAt: iso(item.listedAt),
        soldAt: iso(item.soldAt),
        cycle: item.id === row.id ? "current" : "earlier",
      })),
    fields: [
      field("Category", propertyType, "current", "Current MLS record"),
      field("Neighbourhood", community.value, community.source, community.detail),
      field("Bedrooms", row.beds == null ? null : String(row.beds), "current", "Current MLS record"),
      field("Bathrooms", row.baths == null ? null : String(row.baths), "current", "Current MLS record"),
      field("Living area", sqftField.value, sqftField.source, sqftField.detail),
      field("Year built", yearField.value, yearField.source, yearField.detail),
      field("Parking", row.parkingSpaces == null ? null : String(row.parkingSpaces), "current", "Current MLS record"),
      field("Garage", garage.value, garage.source, garage.detail),
      field("Lot", lot.value, lot.source, lot.detail),
    ],
    missingEssential,
  };
}

function typedCity(query: string): string {
  const parts = query.split(",").map((part) => part.trim()).filter(Boolean);
  return parts[1] ?? "";
}

function directoryDraft(input: {
  query: string;
  addressLine: string;
  city: string;
  province: string | null;
  postalCode: string | null;
  community: string | null;
  lat: number;
  lng: number;
  note: string;
}): DiscoveredSubject {
  return {
    origin: "MANUAL",
    mlsNumber: null,
    addressLine: input.addressLine,
    unitNumber: unitOf(input.query),
    city: input.city || typedCity(input.query),
    province: input.province ?? "ON",
    postalCode: input.postalCode,
    community: input.community,
    propertyType: null,
    beds: null,
    baths: null,
    sqft: null,
    yearBuilt: null,
    parkingSpaces: null,
    garageType: null,
    lotSizeArea: null,
    lat: input.lat,
    lng: input.lng,
    location: { quality: "street", note: input.note },
    photos: [],
    history: [],
    fields: [
      field("Category", null, "unknown"),
      field("Bedrooms", null, "unknown"),
      field("Bathrooms", null, "unknown"),
      field("Living area", null, "unknown"),
      field("Year built", null, "unknown"),
    ],
    missingEssential: ["propertyType"],
  };
}

async function directorySubject(query: string): Promise<DiscoveredSubject | null> {
  const civic = civicOf(query);
  const tokens = streetTokens(query);
  const suggestions = await photonAddressAutocomplete(query);
  const suggestion = suggestions.find((item) => {
    if (item.lat == null || item.lng == null) return false;
    const label = normalize(item.label);
    if (civic && civicOf(item.label) && civicOf(item.label) !== civic) return false;
    return tokens.length === 0 || tokens.some((token) => label.includes(token));
  });
  if (suggestion?.lat != null && suggestion.lng != null) {
    const precise = Boolean(suggestion.houseNumber);
    const street = query.split(",")[0]?.trim() || suggestion.label;
    return directoryDraft({
      query,
      addressLine: civic && !civicOf(suggestion.label) ? street : suggestion.label,
      city: suggestion.city ?? typedCity(query),
      province: suggestion.province ?? "ON",
      postalCode: suggestion.postalCode ?? null,
      community: suggestion.community ?? null,
      lat: suggestion.lat,
      lng: suggestion.lng,
      note: precise
        ? "No MLS record matched. The address directory confirmed this house number. Specifications are unknown until you enter them. Nearby listings were not used. © OpenStreetMap contributors."
        : "No MLS record matched. The address directory matched the street, so this pin is approximate. Specifications are unknown until you enter them. Nearby listings were not used. © OpenStreetMap contributors.",
    });
  }

  const geocoded = await geocodeAddress(`${query}, Ontario, Canada`);
  if (!geocoded || geocoded.precision !== "street") return null;
  const street = query.split(",")[0]?.trim() || query;
  return directoryDraft({
    query,
    addressLine: street,
    city: typedCity(query),
    province: "ON",
    postalCode: null,
    community: null,
    lat: geocoded.lat,
    lng: geocoded.lng,
    note: `No MLS record matched. Location is a ${geocoded.precision} result from ${geocoded.source}. Specifications are unknown until you enter them. Nearby listings were not used.`,
  });
}

function toCandidate(row: DiscoveryRow): DiscoveryCandidate {
  return {
    mlsNumber: row.mlsNumber,
    addressLine: row.addressLine,
    unitNumber: row.unitNumber,
    city: row.city,
    status: row.status,
    propertyType: row.propertyType,
  };
}

export async function discoverStudioSubject(input: {
  query?: string | null;
  mlsNumber?: string | null;
  workspaceId: string;
}): Promise<DiscoveryResult> {
  const query = (input.mlsNumber ?? input.query ?? "").trim();
  if (query.length < 3) return { subject: null, candidates: [], ambiguous: false };
  const access = await resolveCmaMlsAccess(input.workspaceId);

  const civic = civicOf(query);
  const tokens = streetTokens(query).slice(0, 3);
  const addressMatch =
    civic && tokens.length > 0
      ? {
          AND: [
            { addressLine: { contains: civic, mode: "insensitive" as const } },
            ...tokens.map((token) => ({
              addressLine: { contains: token, mode: "insensitive" as const },
            })),
          ],
        }
      : null;
  const rows = await prisma.listing.findMany({
    where: {
      AND: [
        { transactionType: "SALE" },
        { dataSource: "mls" },
        excludeStagingSnapshotWhere(),
        {
          OR: [
            { mlsNumber: { equals: query, mode: "insensitive" } },
            ...(addressMatch ? [addressMatch] : []),
          ],
        },
      ],
    },
    take: 40,
    orderBy: { updatedAtMls: "desc" },
    select: {
      id: true,
      mlsNumber: true,
      addressLine: true,
      unitNumber: true,
      city: true,
      province: true,
      postalCode: true,
      community: true,
      status: true,
      propertyType: true,
      beds: true,
      baths: true,
      sqft: true,
      yearBuilt: true,
      parkingSpaces: true,
      lat: true,
      lng: true,
      listPrice: true,
      soldPrice: true,
      listedAt: true,
      soldAt: true,
      facts: true,
    },
  });

  const entitledRows = rows
    .filter((row) => cmaStatusAllowed(row.status, access))
    .map((row) => ({
      ...row,
      soldPrice: access.canReadSold ? row.soldPrice : null,
      soldAt: access.canReadSold ? row.soldAt : null,
    }));
  const selected = selectDiscoveryRows(query, entitledRows);
  if (selected.ambiguous) {
    return {
      subject: null,
      candidates: selected.candidates.map(toCandidate),
      ambiguous: true,
    };
  }
  if (!selected.subject) {
    if (input.mlsNumber) return { subject: null, candidates: [], ambiguous: false };
    const directory = await directorySubject(query);
    return { subject: directory, candidates: [], ambiguous: false };
  }

  const media = await prisma.listingMedia.findMany({
    where: { listingId: selected.subject.id },
    orderBy: { sortOrder: "asc" },
    take: 6,
    select: { url: true },
  });
  const photos = media
    .map((item) => listingPhotoSrc(item.url))
    .filter((url): url is string => Boolean(url));
  return {
    subject: subjectFromRow(
      selected.subject,
      access.canReadHistory ? selected.history : [selected.subject],
      photos,
    ),
    candidates: [],
    ambiguous: false,
  };
}
