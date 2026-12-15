/**
 * CMA Studio subject validation.
 * Manual subjects stay on the CMA record. They are never inserted as listings.
 */

import {
  CMA_JSON_VERSION,
  type CmaSubjectSnapshot,
} from "@/lib/cma/schema";

export const STUDIO_PROPERTY_TYPES = [
  "DETACHED",
  "SEMI_DETACHED",
  "TOWNHOUSE",
  "CONDO_TOWNHOUSE",
  "CONDO_APT",
  "MULTIPLEX",
] as const;

export type StudioPropertyType = (typeof STUDIO_PROPERTY_TYPES)[number];
export type StudioOrigin = "MLS" | "HISTORICAL" | "MANUAL";

export type StudioSubjectInput = {
  origin: StudioOrigin;
  mlsNumber?: string | null;
  addressLine: string;
  unitNumber?: string | null;
  city: string;
  province?: string | null;
  postalCode?: string | null;
  community?: string | null;
  propertyType: string;
  beds: number | null;
  baths: number | null;
  sqft?: number | null;
  lat: number;
  lng: number;
  yearBuilt?: number | null;
  parkingSpaces?: number | null;
  lotSizeArea?: string | null;
  garageType?: string | null;
  features?: string | null;
  conditionNote?: string | null;
  agentNotes?: string | null;
};

export type StudioSubjectResult =
  | { ok: true; subject: CmaSubjectSnapshot }
  | { ok: false; message: string };

function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

export function buildStudioSubject(input: StudioSubjectInput): StudioSubjectResult {
  const addressLine = input.addressLine.trim();
  const city = input.city.trim();
  if (addressLine.length < 4) {
    return { ok: false, message: "A complete property address is required." };
  }
  if (city.length < 2) {
    return { ok: false, message: "City is required." };
  }
  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lng)) {
    return { ok: false, message: "Property location could not be resolved." };
  }
  if (input.lat < -90 || input.lat > 90 || input.lng < -180 || input.lng > 180) {
    return { ok: false, message: "Property location could not be resolved." };
  }
  if (
    !STUDIO_PROPERTY_TYPES.includes(input.propertyType as StudioPropertyType)
  ) {
    return { ok: false, message: "Property category is required." };
  }
  if (input.beds != null && (!Number.isFinite(input.beds) || input.beds < 0)) {
    return { ok: false, message: "Bedrooms must be unknown or zero or more." };
  }
  if (input.baths != null && (!Number.isFinite(input.baths) || input.baths < 0)) {
    return { ok: false, message: "Bathrooms must be unknown or zero or more." };
  }
  const mlsNumber = blankToNull(input.mlsNumber);
  if (input.origin === "MANUAL" && mlsNumber) {
    return {
      ok: false,
      message: "A manual property cannot be given an MLS number.",
    };
  }
  if (input.origin !== "MANUAL" && !mlsNumber) {
    return { ok: false, message: "Choose the listing record for this property." };
  }

  const subject: CmaSubjectSnapshot = {
    version: CMA_JSON_VERSION,
    mlsNumber,
    addressLine,
    unitNumber: blankToNull(input.unitNumber),
    city,
    community: blankToNull(input.community),
    postalCode: blankToNull(input.postalCode),
    propertyType: input.propertyType,
    beds: input.beds,
    baths: input.baths,
    sqft: input.sqft ?? null,
    livingAreaRange: null,
    parkingSpaces: input.parkingSpaces ?? null,
    yearBuilt: input.yearBuilt ?? null,
    lotSizeArea: blankToNull(input.lotSizeArea),
    garageType: blankToNull(input.garageType),
    features: blankToNull(input.features),
    conditionNote: blankToNull(input.conditionNote),
    agentNotes: blankToNull(input.agentNotes),
    taxes: null,
    maintenanceFee: null,
    listPrice: null,
    lat: input.lat,
    lng: input.lng,
    origin: input.origin,
    province: blankToNull(input.province) ?? "ON",
  };
  return { ok: true, subject };
}
