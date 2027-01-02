/**
 * Smart Property Matching — explainable 0–100 compatibility.
 * Confirmed buyer preferences take precedence over inferred behaviour.
 * Missing preferences and listing attributes are never invented.
 */

import type { BuyerIntentCriteria } from "@/lib/agent/buyer-intent";

export const PROPERTY_MATCH_HIGH_MIN = 70;
export const PROPERTY_MATCH_CANDIDATE_TAKE = 40;
export const PROPERTY_MATCH_RESULT_TAKE = 6;

export type PreferenceOrigin = "confirmed" | "inferred" | "missing";

export type MatchPreferenceField<T> = {
  value: T;
  origin: PreferenceOrigin;
};

export type ConfirmedBuyerPreferences = {
  cities: string[];
  communities: string[];
  propertyTypes: string[];
  minPrice: number | null;
  maxPrice: number | null;
  minBeds: number | null;
  transactionType: string | null;
};

export type ObservedListingBehaviour = {
  viewedMls: string[];
  savedMls: string[];
  repeatViewMls: string[];
  inferredMinBaths: number | null;
  inferredMinParking: number | null;
};

export type MergedMatchPreferences = {
  cities: MatchPreferenceField<string[]>;
  communities: MatchPreferenceField<string[]>;
  propertyTypes: MatchPreferenceField<string[]>;
  minPrice: MatchPreferenceField<number | null>;
  maxPrice: MatchPreferenceField<number | null>;
  minBeds: MatchPreferenceField<number | null>;
  minBaths: MatchPreferenceField<number | null>;
  minParking: MatchPreferenceField<number | null>;
  transactionType: MatchPreferenceField<"SALE" | "LEASE" | null>;
  source: "confirmed" | "inferred" | "mixed" | "none";
};

export type ListingMatchInput = {
  mlsNumber: string;
  status: string;
  transactionType: string;
  propertyType: string;
  listPrice: number | null;
  beds: number | null;
  baths: number | null;
  parkingSpaces: number | null;
  city: string | null;
  community: string | null;
};

export type PropertyMatchReason = {
  key: string;
  label: string;
  origin: PreferenceOrigin;
};

export type PropertyMatchResult = {
  mlsNumber: string;
  score: number;
  eligible: boolean;
  hardFailed: boolean;
  reasons: PropertyMatchReason[];
  mismatches: PropertyMatchReason[];
};

function cleanStrings(values: string[] | null | undefined): string[] {
  if (!values) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = raw.trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

function includesInsensitive(values: string[], candidate: string | null): boolean {
  if (!candidate) return false;
  const needle = candidate.trim().toLowerCase();
  return values.some((value) => value.trim().toLowerCase() === needle);
}

function asTransactionType(
  value: string | null | undefined,
): "SALE" | "LEASE" | null {
  if (value === "SALE" || value === "LEASE") return value;
  return null;
}

function field<T>(value: T, origin: PreferenceOrigin): MatchPreferenceField<T> {
  return { value, origin };
}

export function mergeBuyerMatchPreferences(input: {
  confirmed: ConfirmedBuyerPreferences | null;
  inferred: BuyerIntentCriteria | null;
  observed?: ObservedListingBehaviour | null;
}): MergedMatchPreferences {
  const confirmed = input.confirmed;
  const inferred = input.inferred;
  const observed = input.observed;

  const confirmedCities = cleanStrings(confirmed?.cities);
  const inferredCities = cleanStrings(inferred?.cities);
  const confirmedCommunities = cleanStrings(confirmed?.communities);
  const inferredCommunities = cleanStrings(inferred?.communities);
  const confirmedTypes = cleanStrings(confirmed?.propertyTypes);
  const inferredTypes = cleanStrings(inferred?.propertyTypes);
  const confirmedTxn = asTransactionType(confirmed?.transactionType);
  const inferredTxn = asTransactionType(inferred?.transactionType);

  const cities =
    confirmedCities.length > 0
      ? field(confirmedCities, "confirmed")
      : inferredCities.length > 0
        ? field(inferredCities, "inferred")
        : field<string[]>([], "missing");
  const communities =
    confirmedCommunities.length > 0
      ? field(confirmedCommunities, "confirmed")
      : inferredCommunities.length > 0
        ? field(inferredCommunities, "inferred")
        : field<string[]>([], "missing");
  const propertyTypes =
    confirmedTypes.length > 0
      ? field(confirmedTypes, "confirmed")
      : inferredTypes.length > 0
        ? field(inferredTypes, "inferred")
        : field<string[]>([], "missing");
  const minPrice =
    confirmed?.minPrice != null
      ? field(confirmed.minPrice, "confirmed")
      : inferred?.minPrice != null
        ? field(inferred.minPrice, "inferred")
        : field<number | null>(null, "missing");
  const maxPrice =
    confirmed?.maxPrice != null
      ? field(confirmed.maxPrice, "confirmed")
      : inferred?.maxPrice != null
        ? field(inferred.maxPrice, "inferred")
        : field<number | null>(null, "missing");
  const minBeds =
    confirmed?.minBeds != null
      ? field(confirmed.minBeds, "confirmed")
      : inferred?.minBeds != null
        ? field(inferred.minBeds, "inferred")
        : field<number | null>(null, "missing");
  const minBaths =
    observed?.inferredMinBaths != null
      ? field(observed.inferredMinBaths, "inferred")
      : field<number | null>(null, "missing");
  const minParking =
    observed?.inferredMinParking != null
      ? field(observed.inferredMinParking, "inferred")
      : field<number | null>(null, "missing");
  const transactionType =
    confirmedTxn != null
      ? field(confirmedTxn, "confirmed")
      : inferredTxn != null
        ? field(inferredTxn, "inferred")
        : field<"SALE" | "LEASE" | null>(null, "missing");

  const origins = [
    cities.origin,
    communities.origin,
    propertyTypes.origin,
    minPrice.origin,
    maxPrice.origin,
    minBeds.origin,
    minBaths.origin,
    minParking.origin,
    transactionType.origin,
  ];
  const hasConfirmed = origins.includes("confirmed");
  const hasInferred = origins.includes("inferred");
  const source = hasConfirmed && hasInferred
    ? "mixed"
    : hasConfirmed
      ? "confirmed"
      : hasInferred
        ? "inferred"
        : "none";

  return {
    cities,
    communities,
    propertyTypes,
    minPrice,
    maxPrice,
    minBeds,
    minBaths,
    minParking,
    transactionType,
    source,
  };
}

export function hasScorableMatchPreferences(
  prefs: MergedMatchPreferences,
): boolean {
  return (
    prefs.cities.value.length > 0 ||
    prefs.communities.value.length > 0 ||
    prefs.propertyTypes.value.length > 0 ||
    prefs.minPrice.value != null ||
    prefs.maxPrice.value != null ||
    prefs.minBeds.value != null ||
    prefs.minBaths.value != null ||
    prefs.minParking.value != null ||
    prefs.transactionType.value != null
  );
}

function hardFail(
  listing: ListingMatchInput,
  prefs: MergedMatchPreferences,
): PropertyMatchReason | null {
  if (
    prefs.transactionType.origin === "confirmed" &&
    prefs.transactionType.value &&
    listing.transactionType !== prefs.transactionType.value
  ) {
    return {
      key: "transactionType",
      label: "Listing transaction type does not match the confirmed intent",
      origin: "confirmed",
    };
  }
  if (
    prefs.cities.origin === "confirmed" &&
    prefs.cities.value.length > 0 &&
    !includesInsensitive(prefs.cities.value, listing.city)
  ) {
    return {
      key: "city",
      label: "Listing city is outside the confirmed cities",
      origin: "confirmed",
    };
  }
  if (
    prefs.communities.origin === "confirmed" &&
    prefs.communities.value.length > 0 &&
    !includesInsensitive(prefs.communities.value, listing.community)
  ) {
    return {
      key: "community",
      label: "Listing neighbourhood is outside the confirmed neighbourhoods",
      origin: "confirmed",
    };
  }
  if (
    prefs.maxPrice.origin === "confirmed" &&
    prefs.maxPrice.value != null &&
    listing.listPrice != null &&
    listing.listPrice > prefs.maxPrice.value
  ) {
    return {
      key: "maxPrice",
      label: "List price is above the confirmed maximum budget",
      origin: "confirmed",
    };
  }
  if (
    prefs.minPrice.origin === "confirmed" &&
    prefs.minPrice.value != null &&
    listing.listPrice != null &&
    listing.listPrice < prefs.minPrice.value
  ) {
    return {
      key: "minPrice",
      label: "List price is below the confirmed minimum budget",
      origin: "confirmed",
    };
  }
  if (
    prefs.propertyTypes.origin === "confirmed" &&
    prefs.propertyTypes.value.length > 0 &&
    !includesInsensitive(prefs.propertyTypes.value, listing.propertyType)
  ) {
    return {
      key: "propertyType",
      label: "Property type does not match the confirmed preference",
      origin: "confirmed",
    };
  }
  if (
    prefs.minBeds.origin === "confirmed" &&
    prefs.minBeds.value != null &&
    listing.beds != null &&
    listing.beds < prefs.minBeds.value
  ) {
    return {
      key: "minBeds",
      label: "Bedrooms are below the confirmed minimum",
      origin: "confirmed",
    };
  }
  return null;
}

export function scorePropertyMatch(input: {
  listing: ListingMatchInput;
  prefs: MergedMatchPreferences;
  observed?: ObservedListingBehaviour | null;
}): PropertyMatchResult {
  const { listing, prefs } = input;
  const observed = input.observed;
  const reasons: PropertyMatchReason[] = [];
  const mismatches: PropertyMatchReason[] = [];

  if (listing.status !== "ACTIVE") {
    return {
      mlsNumber: listing.mlsNumber,
      score: 0,
      eligible: false,
      hardFailed: true,
      reasons,
      mismatches: [
        {
          key: "status",
          label: "Listing is not an active MLS listing",
          origin: "missing",
        },
      ],
    };
  }

  const failed = hardFail(listing, prefs);
  if (failed) {
    return {
      mlsNumber: listing.mlsNumber,
      score: 0,
      eligible: false,
      hardFailed: true,
      reasons,
      mismatches: [failed],
    };
  }

  let earned = 0;
  let possible = 0;

  const add = (
    key: string,
    weight: number,
    origin: PreferenceOrigin,
    matched: boolean | null,
    matchLabel: string,
    missLabel: string,
  ) => {
    if (origin === "missing" || matched == null) return;
    possible += weight;
    if (matched) {
      earned += weight;
      reasons.push({ key, label: matchLabel, origin });
    } else {
      mismatches.push({ key, label: missLabel, origin });
    }
  };

  add(
    "city",
    prefs.cities.origin === "confirmed" ? 22 : 14,
    prefs.cities.origin,
    prefs.cities.value.length === 0
      ? null
      : listing.city
        ? includesInsensitive(prefs.cities.value, listing.city)
        : null,
    "City matches the buyer preference",
    "City does not match the buyer preference",
  );
  add(
    "community",
    prefs.communities.origin === "confirmed" ? 12 : 8,
    prefs.communities.origin,
    prefs.communities.value.length === 0
      ? null
      : listing.community
        ? includesInsensitive(prefs.communities.value, listing.community)
        : null,
    "Neighbourhood matches the buyer preference",
    "Neighbourhood does not match the buyer preference",
  );
  add(
    "transactionType",
    prefs.transactionType.origin === "confirmed" ? 10 : 6,
    prefs.transactionType.origin,
    prefs.transactionType.value
      ? listing.transactionType === prefs.transactionType.value
      : null,
    "Purchase or rental intent matches",
    "Purchase or rental intent does not match",
  );

  const budgetOrigin =
    prefs.minPrice.origin === "confirmed" || prefs.maxPrice.origin === "confirmed"
      ? "confirmed"
      : prefs.minPrice.origin === "inferred" || prefs.maxPrice.origin === "inferred"
        ? "inferred"
        : "missing";
  const budgetSpecified =
    prefs.minPrice.value != null || prefs.maxPrice.value != null;
  add(
    "budget",
    budgetOrigin === "confirmed" ? 20 : 12,
    budgetSpecified ? budgetOrigin : "missing",
    !budgetSpecified
      ? null
      : listing.listPrice == null
        ? null
        : (prefs.minPrice.value == null || listing.listPrice >= prefs.minPrice.value) &&
          (prefs.maxPrice.value == null || listing.listPrice <= prefs.maxPrice.value),
    "Price is within the buyer budget",
    "Price is outside the buyer budget",
  );
  add(
    "propertyType",
    prefs.propertyTypes.origin === "confirmed" ? 12 : 8,
    prefs.propertyTypes.origin,
    prefs.propertyTypes.value.length === 0
      ? null
      : includesInsensitive(prefs.propertyTypes.value, listing.propertyType),
    "Property type matches the buyer preference",
    "Property type does not match the buyer preference",
  );
  add(
    "beds",
    prefs.minBeds.origin === "confirmed" ? 10 : 6,
    prefs.minBeds.origin,
    prefs.minBeds.value == null
      ? null
      : listing.beds == null
        ? null
        : listing.beds >= prefs.minBeds.value,
    "Bedrooms meet the buyer preference",
    "Bedrooms are below the buyer preference",
  );
  add(
    "baths",
    6,
    prefs.minBaths.origin,
    prefs.minBaths.value == null
      ? null
      : listing.baths == null
        ? null
        : listing.baths >= prefs.minBaths.value,
    "Bathrooms meet observed browsing preference",
    "Bathrooms are below observed browsing preference",
  );
  add(
    "parking",
    6,
    prefs.minParking.origin,
    prefs.minParking.value == null
      ? null
      : listing.parkingSpaces == null
        ? null
        : listing.parkingSpaces >= prefs.minParking.value,
    "Parking meets observed browsing preference",
    "Parking is below observed browsing preference",
  );

  if (observed?.savedMls.includes(listing.mlsNumber)) {
    earned += 8;
    possible += 8;
    reasons.push({
      key: "saved",
      label: "Buyer saved this listing",
      origin: "inferred",
    });
  } else if (observed?.repeatViewMls.includes(listing.mlsNumber)) {
    earned += 6;
    possible += 6;
    reasons.push({
      key: "repeatView",
      label: "Buyer viewed this listing more than once",
      origin: "inferred",
    });
  } else if (observed?.viewedMls.includes(listing.mlsNumber)) {
    earned += 3;
    possible += 3;
    reasons.push({
      key: "viewed",
      label: "Buyer recently viewed this listing",
      origin: "inferred",
    });
  }

  const score =
    possible > 0 ? Math.max(0, Math.min(100, Math.round((earned / possible) * 100))) : 0;

  return {
    mlsNumber: listing.mlsNumber,
    score,
    eligible: possible > 0,
    hardFailed: false,
    reasons,
    mismatches,
  };
}

export function rankPropertyMatches(
  results: PropertyMatchResult[],
  take = PROPERTY_MATCH_RESULT_TAKE,
): PropertyMatchResult[] {
  return results
    .filter((row) => row.eligible && !row.hardFailed)
    .sort((a, b) => b.score - a.score || a.mlsNumber.localeCompare(b.mlsNumber))
    .slice(0, take);
}

export function inferObservedMinimums(
  listings: Array<{ baths: number | null; parkingSpaces: number | null }>,
): { inferredMinBaths: number | null; inferredMinParking: number | null } {
  if (listings.length < 2) {
    return { inferredMinBaths: null, inferredMinParking: null };
  }
  const baths = listings
    .map((row) => row.baths)
    .filter((value): value is number => value != null && value > 0)
    .sort((a, b) => a - b);
  const parking = listings
    .map((row) => row.parkingSpaces)
    .filter((value): value is number => value != null && value > 0)
    .sort((a, b) => a - b);
  return {
    inferredMinBaths: baths.length >= 2 ? baths[0] ?? null : null,
    inferredMinParking: parking.length >= 2 ? parking[0] ?? null : null,
  };
}
