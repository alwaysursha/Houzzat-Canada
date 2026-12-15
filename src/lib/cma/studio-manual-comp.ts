/**
 * Agent-provided comparables stay on the CMA report.
 * They are never inserted into MLS inventory.
 */

import type { CmaSelectedComp } from "@/lib/cma/schema";

export type AgentComparableInput = {
  id: string;
  role: "SOLD" | "ACTIVE" | "CONDITIONAL";
  addressLine: string;
  city: string;
  propertyType: string;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  lat: number | null;
  lng: number | null;
  listPrice: number | null;
  soldPrice: number | null;
  soldAt: string | null;
  note: string;
};

export type AgentComparableResult =
  | { ok: true; comp: CmaSelectedComp }
  | { ok: false; message: string };

const PROVENANCE = "Agent-provided transaction. Not an MLS record.";

export function buildAgentComparable(input: AgentComparableInput): AgentComparableResult {
  const addressLine = input.addressLine.trim();
  const city = input.city.trim();
  const note = input.note.trim();
  if (addressLine.length < 4) return { ok: false, message: "A property address is required." };
  if (city.length < 2) return { ok: false, message: "City is required." };
  if (note.length < 3) {
    return { ok: false, message: "Describe where this transaction information came from." };
  }
  if (input.role === "SOLD" && !(input.soldPrice != null && input.soldPrice > 0)) {
    return { ok: false, message: "A sold comparable needs the recorded sold price." };
  }
  if (input.role !== "SOLD" && !(input.listPrice != null && input.listPrice > 0)) {
    return { ok: false, message: "An active comparable needs the asking price." };
  }
  const id = input.id.trim();
  if (!id.startsWith("agent-")) {
    return { ok: false, message: "An agent-provided comparable cannot use an MLS number." };
  }
  const comp: CmaSelectedComp = {
    mlsNumber: id,
    source: "AGENT",
    role: input.role,
    score: 0,
    reasons: [PROVENANCE, note],
    negativeReasons: [],
    outlier: false,
    distanceKm: null,
    property: {
      addressLine,
      unitNumber: null,
      city,
      community: null,
      postalCode: null,
      propertyType: input.propertyType.trim() || "UNKNOWN",
      beds: input.beds,
      baths: input.baths,
      sqft: input.sqft,
      livingAreaRange: null,
      parkingSpaces: null,
      yearBuilt: null,
      maintenanceFee: null,
      listPrice: input.listPrice ?? 0,
      soldPrice: input.role === "SOLD" ? input.soldPrice : null,
      soldAt: input.role === "SOLD" ? input.soldAt : null,
      listedAt: null,
      daysOnMarket: 0,
      status: input.role === "SOLD" ? "SOLD" : input.role === "CONDITIONAL" ? "SOLD_CONDITIONAL" : "ACTIVE",
      lat: input.lat,
      lng: input.lng,
    },
  };
  return { ok: true, comp };
}
