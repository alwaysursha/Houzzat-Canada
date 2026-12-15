/**
 * Sold-evidence valuation. One calculator for the studio, mobile API,
 * public report, and PDF.
 *
 * Actual sold price is the recorded sale when the comparable is SOLD and the
 * price is a positive finite number. Asking prices and missing prices are
 * not sold evidence and are never treated as zero.
 *
 * Adjusted comparable price equals the actual sold price plus the agent's
 * adjustment only when the amount is present and the reason is at least
 * three characters. The recorded sale is not rewritten.
 *
 * Median uses the middle value, or the mean of the two middle values rounded
 * to the nearest dollar when the count is even. A range is the minimum and
 * maximum of that series. Outliers are left out when any other sold price
 * remains.
 *
 * Median price per square foot uses actual sold price and a positive area.
 *
 * The system-supported indicated range is the score-weighted mean of the
 * adjusted prices, weight at least 1, plus or minus 4 percent, each step
 * rounded to the nearest dollar. It is an illustration, not an appraisal.
 * Fewer than three sold comparables is limited evidence. None produces no
 * indicated range.
 */

import type { CmaSelectedComp } from "@/lib/cma/schema";

export type StudioCriteria = {
  radiusKm: number;
  soldAgeDays: number;
  expand: boolean;
  /** How many ranked sold comparables to keep. Omitted uses the engine default. */
  soldLimit?: number;
  /** How many ranked active and conditional listings to keep. Zero skips competition. */
  competitionLimit?: number;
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

export const INDICATED_SPREAD_RATIO = 0.04;

type PricedComp = {
  role: string;
  score?: number;
  outlier?: boolean;
  property: { soldPrice: number | null; sqft?: number | null };
  adjustmentAmount?: number | null;
  adjustmentReason?: string | null;
};

export function actualSoldPrice(comp: PricedComp): number | null {
  if (comp.role !== "SOLD") return null;
  const sold = comp.property.soldPrice;
  if (typeof sold !== "number" || !Number.isFinite(sold) || sold <= 0) return null;
  return sold;
}

/** Adjusted comparable price. The recorded sale is unchanged. */
export function soldEvidencePrice(comp: PricedComp): number | null {
  const sold = actualSoldPrice(comp);
  if (sold == null) return null;
  const reason = comp.adjustmentReason?.trim() ?? "";
  if (
    typeof comp.adjustmentAmount !== "number" ||
    !Number.isFinite(comp.adjustmentAmount) ||
    reason.length < 3
  ) {
    return sold;
  }
  return sold + comp.adjustmentAmount;
}

export type SoldValuation = {
  soldCount: number;
  actualMedian: number | null;
  actualLow: number | null;
  actualHigh: number | null;
  adjustedMedian: number | null;
  adjustedLow: number | null;
  adjustedHigh: number | null;
  medianPricePerSqft: number | null;
  indicatedMid: number | null;
  indicatedLow: number | null;
  indicatedHigh: number | null;
  quality: "HIGH" | "GOOD" | "LIMITED" | "INSUFFICIENT";
  note: string;
};

function series(comps: PricedComp[], priceOf: (comp: PricedComp) => number | null): PricedComp[] {
  const eligible = comps.filter((comp) => priceOf(comp) != null);
  const nonOutlier = eligible.filter((comp) => !comp.outlier);
  return nonOutlier.length > 0 ? nonOutlier : eligible;
}

function medianOf(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
  }
  return sorted[mid]!;
}

function ends(values: number[]): { low: number | null; high: number | null } {
  if (values.length === 0) return { low: null, high: null };
  return { low: Math.min(...values), high: Math.max(...values) };
}

export function valuateSoldComparables(comps: PricedComp[]): SoldValuation {
  const actualRows = series(comps, actualSoldPrice);
  const adjustedRows = series(comps, soldEvidencePrice);
  const actualPrices = actualRows.map((comp) => actualSoldPrice(comp)!);
  const adjustedPrices = adjustedRows.map((comp) => soldEvidencePrice(comp)!);
  const actualMedian = medianOf(actualPrices);
  const adjustedMedian = medianOf(adjustedPrices);
  const actualEnds = ends(actualPrices);
  const adjustedEnds = ends(adjustedPrices);
  const pps = medianOf(
    actualRows
      .filter((comp) => (comp.property.sqft ?? 0) > 0)
      .map((comp) => actualSoldPrice(comp)! / comp.property.sqft!),
  );
  let indicatedMid: number | null = null;
  if (adjustedRows.length > 0) {
    let numerator = 0;
    let denominator = 0;
    for (const comp of adjustedRows) {
      const weight = Math.max(comp.score ?? 1, 1);
      numerator += soldEvidencePrice(comp)! * weight;
      denominator += weight;
    }
    indicatedMid = denominator > 0 ? Math.round(numerator / denominator) : null;
  }
  const spread = indicatedMid == null ? null : Math.round(indicatedMid * INDICATED_SPREAD_RATIO);
  const soldCount = actualPrices.length;
  const quality =
    soldCount >= 6 ? "HIGH" : soldCount >= 3 ? "GOOD" : soldCount > 0 ? "LIMITED" : "INSUFFICIENT";
  return {
    soldCount,
    actualMedian,
    actualLow: actualEnds.low,
    actualHigh: actualEnds.high,
    adjustedMedian,
    adjustedLow: adjustedEnds.low,
    adjustedHigh: adjustedEnds.high,
    medianPricePerSqft: pps,
    indicatedMid,
    indicatedLow: indicatedMid == null || spread == null ? null : indicatedMid - spread,
    indicatedHigh: indicatedMid == null || spread == null ? null : indicatedMid + spread,
    quality,
    note:
      quality === "INSUFFICIENT"
        ? "There are not enough sold comparables to calculate a valuation."
        : quality === "LIMITED"
          ? "The indicated range illustrates the adjusted sold comparables on file. Evidence is limited, and this is not an appraisal."
          : `The indicated range illustrates ${soldCount} adjusted sold comparables. Asking prices are not included.`,
  };
}

export type EvidenceSummary = {
  soldCount: number;
  /** Actual sold median. Adjustments are not included. */
  median: number | null;
  low: number | null;
  high: number | null;
  adjustedMedian: number | null;
  adjustedLow: number | null;
  adjustedHigh: number | null;
  pricePerSqft: number | null;
  indicatedLow: number | null;
  indicatedMid: number | null;
  indicatedHigh: number | null;
  quality: "HIGH" | "GOOD" | "LIMITED" | "INSUFFICIENT";
  note: string;
};

export function summarizeSoldEvidence(comps: CmaSelectedComp[]): EvidenceSummary {
  const valuation = valuateSoldComparables(comps);
  return {
    soldCount: valuation.soldCount,
    median: valuation.actualMedian,
    low: valuation.actualLow,
    high: valuation.actualHigh,
    adjustedMedian: valuation.adjustedMedian,
    adjustedLow: valuation.adjustedLow,
    adjustedHigh: valuation.adjustedHigh,
    pricePerSqft: valuation.medianPricePerSqft,
    indicatedLow: valuation.indicatedLow,
    indicatedMid: valuation.indicatedMid,
    indicatedHigh: valuation.indicatedHigh,
    quality: valuation.quality,
    note: valuation.note,
  };
}

export function resolveSelectionLimits(criteria: StudioCriteria | undefined): {
  soldLimit: number;
  competitionLimit: number;
} {
  return {
    soldLimit: clamp(criteria?.soldLimit ?? 10, 1, 15),
    competitionLimit: clamp(criteria?.competitionLimit ?? 6, 0, 12),
  };
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
