/**
 * Sold-evidence valuation. Asking prices are never treated as sold prices.
 * An adjustment is ignored unless the agent recorded a reason.
 */

import type { CmaSelectedComp } from "@/lib/cma/schema";

export type StudioCriteria = {
  radiusKm: number;
  soldAgeDays: number;
  expand: boolean;
  boundary?: { mode: "radius" } | { mode: "polygon"; ring: { lat: number; lng: number }[] };
};

export type StudioPass = {
  stage: 1 | 2 | 3;
  maxKm: number;
  maxSoldAgeDays: number;
  sqftTolerance: number;
  sameCommunityPreferred: boolean;
};

export function studioPasses(criteria: StudioCriteria): StudioPass[] {
  const radiusKm = clamp(criteria.radiusKm, 0.5, 12);
  const soldAgeDays = clamp(criteria.soldAgeDays, 30, 365);
  const first: StudioPass = {
    stage: 1,
    maxKm: radiusKm,
    maxSoldAgeDays: soldAgeDays,
    sqftTolerance: 0.2,
    sameCommunityPreferred: true,
  };
  if (!criteria.expand) return [first];
  return [
    first,
    {
      stage: 2,
      maxKm: Math.min(Math.max(radiusKm * 2, 3), 12),
      maxSoldAgeDays: Math.max(soldAgeDays, 180),
      sqftTolerance: 0.25,
      sameCommunityPreferred: false,
    },
    {
      stage: 3,
      maxKm: Math.min(Math.max(radiusKm * 4, 8), 12),
      maxSoldAgeDays: 365,
      sqftTolerance: 0.35,
      sameCommunityPreferred: false,
    },
  ];
}

export function expansionExplanation(pass: StudioPass): string {
  if (pass.stage <= 1) {
    return `Searched ${pass.maxKm} km and ${pass.maxSoldAgeDays} days. No filters were relaxed.`;
  }
  return `Fewer than 3 sold comparables matched the tighter search, so it expanded to ${pass.maxKm} km and ${pass.maxSoldAgeDays} days.`;
}

export function soldEvidencePrice(comp: {
  role: string;
  property: { soldPrice: number | null };
  adjustmentAmount?: number | null;
  adjustmentReason?: string | null;
}): number | null {
  if (comp.role !== "SOLD") return null;
  const sold = comp.property.soldPrice;
  if (sold == null || sold <= 0) return null;
  const reason = comp.adjustmentReason?.trim() ?? "";
  if (comp.adjustmentAmount == null || reason.length < 3) return sold;
  return sold + comp.adjustmentAmount;
}

export type EvidenceSummary = {
  soldCount: number;
  median: number | null;
  low: number | null;
  high: number | null;
  pricePerSqft: number | null;
  indicatedLow: number | null;
  indicatedHigh: number | null;
  quality: "HIGH" | "GOOD" | "LIMITED" | "INSUFFICIENT";
  note: string;
};

export function summarizeSoldEvidence(comps: CmaSelectedComp[]): EvidenceSummary {
  const sold = comps.filter((comp) => soldEvidencePrice(comp) != null);
  const prices = sold
    .map((comp) => soldEvidencePrice(comp))
    .filter((price): price is number => price != null)
    .sort((a, b) => a - b);
  if (prices.length === 0) {
    return {
      soldCount: 0,
      median: null,
      low: null,
      high: null,
      pricePerSqft: null,
      indicatedLow: null,
      indicatedHigh: null,
      quality: "INSUFFICIENT",
      note: "There are not enough sold comparables to calculate a valuation.",
    };
  }
  const mid = Math.floor(prices.length / 2);
  const median =
    prices.length % 2 === 0
      ? Math.round((prices[mid - 1]! + prices[mid]!) / 2)
      : prices[mid]!;
  const ppsValues = sold
    .filter((comp) => (comp.property.sqft ?? 0) > 0)
    .map((comp) => soldEvidencePrice(comp)! / comp.property.sqft!);
  const pricePerSqft =
    ppsValues.length > 0
      ? Math.round(ppsValues.reduce((sum, value) => sum + value, 0) / ppsValues.length)
      : null;
  const spread = Math.round(median * 0.04);
  const quality = prices.length >= 6 ? "HIGH" : prices.length >= 3 ? "GOOD" : "LIMITED";
  return {
    soldCount: prices.length,
    median,
    low: prices[0]!,
    high: prices[prices.length - 1]!,
    pricePerSqft,
    indicatedLow: median - spread,
    indicatedHigh: median + spread,
    quality,
    note:
      quality === "LIMITED"
        ? "The range uses the sold comparables on file. Evidence is limited."
        : `The range uses ${prices.length} sold comparables. Asking prices are not included.`,
  };
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
