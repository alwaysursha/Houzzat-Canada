/**
 * Stage 5.12A — Deterministic Advanced CMA engine.
 *
 * Stage A: bounded Neon candidate retrieval (bbox + filters)
 * Stage B: score / widen / sold vs competition / outliers / analysis
 *
 * No AI. No price circularity in selection.
 */

import type { ListingStatus, Prisma, PropertyType } from "@prisma/client";
import { haversineKm } from "@/lib/geo/distance";
import { dedupeCivicHistory, soldWindow } from "@/lib/cma/candidate-pool";
import { boundaryNote, pointInPolygon, searchBox } from "@/lib/cma/geo-boundary";
import { distanceAwayLabel, shownDistanceKm } from "@/lib/cma/report-copy";
import {
  resolveSelectionLimits,
  specificationGap,
  studioPasses,
  valuateSoldComparables,
  type StudioCriteria,
} from "@/lib/cma/valuation";
import { CMA_ENGINE_CONFIG } from "@/lib/cma/config";
import {
  CMA_JSON_VERSION,
  type CmaAnalysis,
  type CmaSelectedComp,
  type CmaSubjectSnapshot,
} from "@/lib/cma/schema";
import { formatBedsPlusLabel, parseListingFacts } from "@/lib/listings/facts";
import { listingPhotoSrc } from "@/lib/listings/photo-src";
import { prisma } from "@/lib/prisma";
import { cmaStatusAllowed, resolveCmaMlsAccess } from "@/lib/cma/mls-access";

type ListingRow = {
  mlsNumber: string;
  status: ListingStatus;
  propertyType: PropertyType;
  listPrice: number;
  soldPrice: number | null;
  beds: number;
  baths: number;
  sqft: number | null;
  parkingSpaces: number;
  yearBuilt: number | null;
  taxes: number | null;
  maintenanceFee: number | null;
  addressLine: string;
  unitNumber: string | null;
  city: string;
  community: string | null;
  postalCode: string | null;
  lat: number;
  lng: number;
  daysOnMarket: number;
  listedAt: Date;
  soldAt: Date | null;
  facts: unknown;
  brokerageName?: string | null;
  media: { url: string; isPrimary: boolean }[];
};

function relatedTypes(type: string): PropertyType[] {
  switch (type) {
    case "DETACHED":
      return ["DETACHED"];
    case "SEMI_DETACHED":
      return ["SEMI_DETACHED", "DETACHED"];
    case "TOWNHOUSE":
      return ["TOWNHOUSE", "CONDO_TOWNHOUSE"];
    case "CONDO_TOWNHOUSE":
      return ["CONDO_TOWNHOUSE", "TOWNHOUSE"];
    case "CONDO_APT":
      return ["CONDO_APT"];
    case "MULTIPLEX":
      return ["MULTIPLEX", "SEMI_DETACHED"];
    default:
      return [type as PropertyType];
  }
}

function normalizeAddressKey(addressLine: string, unit: string | null): string {
  return `${addressLine.trim().toLowerCase()}|${(unit ?? "").trim().toLowerCase()}`;
}

function daysBetween(a: Date, b: Date): number {
  return Math.abs(a.getTime() - b.getTime()) / (1000 * 60 * 60 * 24);
}

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sorted = [...nums].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1]! + sorted[mid]!) / 2;
  }
  return sorted[mid]!;
}

function scoreWeights(propertyType: string) {
  if (propertyType === "CONDO_APT") {
    return {
      type: 18,
      sameBuilding: 22,
      community: 10,
      distance: 12,
      sqft: 14,
      beds: 8,
      baths: 4,
      parking: 4,
      fee: 4,
      recency: 14,
      lot: 0,
      age: 2,
    };
  }
  if (propertyType === "TOWNHOUSE" || propertyType === "CONDO_TOWNHOUSE") {
    return {
      type: 18,
      sameBuilding: 6,
      community: 14,
      distance: 14,
      sqft: 14,
      beds: 10,
      baths: 4,
      parking: 8,
      fee: 0,
      recency: 12,
      lot: 4,
      age: 4,
    };
  }
  // DETACHED / SEMI / default
  return {
    type: 16,
    sameBuilding: 4,
    community: 14,
    distance: 14,
    sqft: 14,
    beds: 10,
    baths: 4,
    parking: 6,
    fee: 0,
    recency: 12,
    lot: 10,
    age: 4,
  };
}

function toSubjectSnapshot(row: ListingRow): CmaSubjectSnapshot {
  const facts = parseListingFacts(row.facts);
  return {
    version: CMA_JSON_VERSION,
    mlsNumber: row.mlsNumber,
    addressLine: row.addressLine,
    unitNumber: row.unitNumber,
    city: row.city,
    community: row.community,
    postalCode: row.postalCode,
    propertyType: String(row.propertyType),
    beds: row.beds,
    baths: row.baths,
    sqft: row.sqft,
    livingAreaRange: facts?.livingAreaRange ?? null,
    parkingSpaces: row.parkingSpaces,
    yearBuilt: row.yearBuilt,
    taxes: row.taxes,
    maintenanceFee: row.maintenanceFee,
    listPrice: row.listPrice,
    lat: row.lat,
    lng: row.lng,
    lotSizeArea:
      facts?.lotSizeArea != null ? String(facts.lotSizeArea) : null,
    lotSizeUnits: facts?.lotSizeUnits ?? null,
    garageType: facts?.garageType ?? null,
    architecturalStyle: facts?.architecturalStyle ?? undefined,
  };
}

function toCompProperty(row: ListingRow) {
  const facts = parseListingFacts(row.facts);
  const primary =
    row.media.find((m) => m.isPrimary)?.url ?? row.media[0]?.url ?? null;
  return {
    addressLine: row.addressLine,
    unitNumber: row.unitNumber,
    city: row.city,
    community: row.community,
    postalCode: row.postalCode,
    propertyType: String(row.propertyType),
    beds: row.beds,
    baths: row.baths,
    sqft: row.sqft,
    livingAreaRange: facts?.livingAreaRange ?? null,
    parkingSpaces: row.parkingSpaces,
    yearBuilt: row.yearBuilt,
    maintenanceFee: row.maintenanceFee,
    listPrice: row.listPrice,
    soldPrice: row.soldPrice,
    soldAt: row.soldAt?.toISOString() ?? null,
    listedAt: row.listedAt.toISOString(),
    daysOnMarket: row.daysOnMarket,
    status: String(row.status),
    lat: row.lat,
    lng: row.lng,
    coverImageUrl: primary ? listingPhotoSrc(primary) ?? primary : null,
    lotSizeArea:
      facts?.lotSizeArea != null ? String(facts.lotSizeArea) : null,
    lotSizeUnits: facts?.lotSizeUnits ?? null,
    garageType: facts?.garageType ?? null,
    brokerageName: row.brokerageName?.trim() || null,
  };
}

function scoreCandidate(
  subject: CmaSubjectSnapshot,
  row: ListingRow,
  now: Date,
): {
  score: number;
  reasons: string[];
  negativeReasons: string[];
  distanceKm: number;
  role: "SOLD" | "ACTIVE" | "CONDITIONAL";
} {
  const w = scoreWeights(subject.propertyType);
  const distanceKm = haversineKm(subject.lat, subject.lng, row.lat, row.lng);
  const reasons: string[] = [];
  const negativeReasons: string[] = [];
  let score = 0;

  const role: "SOLD" | "ACTIVE" | "CONDITIONAL" =
    row.status === "SOLD"
      ? "SOLD"
      : row.status === "SOLD_CONDITIONAL"
        ? "CONDITIONAL"
        : "ACTIVE";

  if (row.propertyType === subject.propertyType) {
    score += w.type;
    reasons.push("Same property type");
  } else if (relatedTypes(subject.propertyType).includes(row.propertyType)) {
    score += w.type * 0.55;
    reasons.push("Related property type");
  } else {
    negativeReasons.push("Different property type");
  }

  const sameBuilding =
    normalizeAddressKey(subject.addressLine, subject.unitNumber) !==
      normalizeAddressKey(row.addressLine, row.unitNumber) &&
    subject.addressLine.trim().toLowerCase() ===
      row.addressLine.trim().toLowerCase();
  // Same civic building (different unit) — strong for condos
  const sameCivic =
    subject.addressLine.trim().toLowerCase() ===
      row.addressLine.trim().toLowerCase() &&
    (subject.unitNumber ?? "") !== (row.unitNumber ?? "");
  if (sameCivic || sameBuilding) {
    score += w.sameBuilding;
    reasons.push("Same building / civic address");
  }

  if (
    subject.community &&
    row.community &&
    subject.community.toLowerCase() === row.community.toLowerCase()
  ) {
    score += w.community;
    reasons.push("Same community");
  } else if (subject.community && row.community) {
    negativeReasons.push("Different community");
  }

  // Distance (no price circularity). The sentence uses the same rounded
  // kilometres that are stored and printed on the card.
  const away = distanceAwayLabel(distanceKm);
  if (distanceKm <= 0.4) {
    score += w.distance;
    reasons.push(away);
  } else if (distanceKm <= 1.5) {
    score += w.distance * 0.85;
    reasons.push(away);
  } else if (distanceKm <= 3) {
    score += w.distance * 0.55;
    reasons.push(away);
  } else if (distanceKm <= 8) {
    score += w.distance * 0.25;
    reasons.push(away);
  } else {
    negativeReasons.push("Farther than preferred radius");
  }

  if (subject.sqft && row.sqft) {
    const pct = Math.abs(row.sqft - subject.sqft) / subject.sqft;
    if (pct <= 0.04) {
      score += w.sqft;
      reasons.push("Sqft within 4%");
    } else if (pct <= 0.15) {
      score += w.sqft * 0.75;
      reasons.push("Sqft within 15%");
    } else if (pct <= 0.35) {
      score += w.sqft * 0.35;
    } else {
      negativeReasons.push("Significant size mismatch");
    }
  } else {
    const gap = specificationGap({
      label: "living area",
      subjectKnown: subject.sqft != null,
      comparableKnown: row.sqft != null,
    });
    if (gap) negativeReasons.push(gap);
  }

  if (subject.beds == null) {
    negativeReasons.push("Subject bed count was not recorded");
  } else if (Math.abs(row.beds - subject.beds) < 0.1) {
    score += w.beds;
    reasons.push("Same bed count");
  } else if (Math.abs(row.beds - subject.beds) <= 1) {
    score += w.beds * 0.5;
  } else {
    negativeReasons.push("Bed count differs");
  }

  if (subject.baths == null) {
    negativeReasons.push("Subject bath count was not recorded");
  } else if (Math.abs(row.baths - subject.baths) < 0.25) {
    score += w.baths;
    reasons.push("Same bath count");
  }

  if (subject.parkingSpaces != null && row.parkingSpaces != null) {
    if (row.parkingSpaces === subject.parkingSpaces) {
      score += w.parking;
    } else if (Math.abs(row.parkingSpaces - subject.parkingSpaces) <= 1) {
      score += w.parking * 0.5;
    }
  }

  if (
    w.fee > 0 &&
    subject.maintenanceFee != null &&
    row.maintenanceFee != null &&
    subject.maintenanceFee > 0
  ) {
    const pct =
      Math.abs(row.maintenanceFee - subject.maintenanceFee) /
      subject.maintenanceFee;
    if (pct <= 0.2) score += w.fee;
  }

  if (role === "SOLD" && row.soldAt) {
    const age = daysBetween(now, row.soldAt);
    const half = CMA_ENGINE_CONFIG.soldHalfLifeDays;
    const recencyFactor = Math.pow(0.5, age / half);
    score += w.recency * recencyFactor;
    if (age <= 30) reasons.push(`Sold ${Math.round(age)} days ago`);
    else if (age <= 120) reasons.push(`Sold ${Math.round(age)} days ago`);
    else negativeReasons.push("Older sale");
  } else if (role !== "SOLD") {
    // competition — modest recency on list freshness
    score += w.recency * 0.35;
  }

  const subjectFacts = subject.lotSizeArea;
  const rowFacts = parseListingFacts(row.facts)?.lotSizeArea;
  if (w.lot > 0 && subjectFacts && rowFacts) {
    score += w.lot * 0.6;
    reasons.push("Lot size available for both");
  } else if (w.lot > 0) {
    const gap = specificationGap({
      label: "lot size",
      subjectKnown: Boolean(subjectFacts),
      comparableKnown: Boolean(rowFacts),
    });
    if (gap) negativeReasons.push(gap);
  }

  if (w.age > 0 && subject.yearBuilt && row.yearBuilt) {
    if (Math.abs(subject.yearBuilt - row.yearBuilt) <= 10) {
      score += w.age;
    } else {
      negativeReasons.push("Age band differs");
    }
  }

  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    reasons,
    negativeReasons,
    distanceKm: shownDistanceKm(distanceKm),
    role,
  };
}

function withinSqftTolerance(
  subjectSqft: number | null,
  rowSqft: number | null,
  tolerance: number,
): boolean {
  if (!subjectSqft || !rowSqft) return true; // don't hard-fail incomplete
  return Math.abs(rowSqft - subjectSqft) / subjectSqft <= tolerance;
}

function applyPassFilter(
  subject: CmaSubjectSnapshot,
  row: ListingRow,
  pass: {
    maxKm: number;
    maxSoldAgeDays: number;
    sqftTolerance: number;
    sameCommunityPreferred: boolean;
  },
  now: Date,
  skipRadius = false,
): boolean {
  const distanceKm = haversineKm(subject.lat, subject.lng, row.lat, row.lng);
  if (!skipRadius && distanceKm > pass.maxKm) return false;
  if (!withinSqftTolerance(subject.sqft, row.sqft, pass.sqftTolerance)) {
    return false;
  }
  if (row.status === "SOLD" && row.soldAt) {
    if (daysBetween(now, row.soldAt) > pass.maxSoldAgeDays) return false;
  }
  if (pass.sameCommunityPreferred && subject.community && row.community) {
    // Soft preference handled in scoring; pass 1 still allows others but
    // we keep hard filter only for extreme mismatches — no hard community gate.
  }
  return true;
}

function flagOutliers(sold: CmaSelectedComp[]): CmaSelectedComp[] {
  const prices = sold
    .map((c) => c.property.soldPrice)
    .filter((p): p is number => typeof p === "number" && p > 0)
    .sort((a, b) => a - b);
  if (prices.length < 4) return sold;
  const q1 = prices[Math.floor(prices.length * 0.25)]!;
  const q3 = prices[Math.floor(prices.length * 0.75)]!;
  const iqr = q3 - q1;
  const low = q1 - CMA_ENGINE_CONFIG.outlierIqrMultiplier * iqr;
  const high = q3 + CMA_ENGINE_CONFIG.outlierIqrMultiplier * iqr;
  return sold.map((c) => {
    const price = c.property.soldPrice;
    if (price == null) return c;
    if (price < low || price > high) {
      return {
        ...c,
        outlier: true,
        outlierReason: "Sold price far from peer set (IQR)",
      };
    }
    return c;
  });
}

function dedupeByCivicSold(rows: ListingRow[]): ListingRow[] {
  return dedupeCivicHistory(rows);
}

function buildAnalysis(
  sold: CmaSelectedComp[],
  active: CmaSelectedComp[],
  conditional: CmaSelectedComp[],
  widenStage: number,
): CmaAnalysis {
  const valuation = valuateSoldComparables(sold);

  const strong = sold.filter(
    (c) => c.score >= CMA_ENGINE_CONFIG.strongScoreFloor && !c.outlier,
  ).length;
  const medianDist = median(
    sold.flatMap((comp) => (comp.distanceKm == null ? [] : [comp.distanceKm])),
  );
  const limitedInventory = strong < CMA_ENGINE_CONFIG.minStrongSoldForGood;

  let confidence: CmaAnalysis["confidence"] = "LIMITED";
  const confidenceReasons: string[] = [];
  if (strong >= CMA_ENGINE_CONFIG.minStrongSoldForHigh && widenStage <= 1) {
    confidence = "HIGH";
    confidenceReasons.push(`${strong} strong recent comps`);
  } else if (strong >= CMA_ENGINE_CONFIG.minStrongSoldForGood) {
    confidence = "GOOD";
    confidenceReasons.push(`${strong} usable sold comps`);
  } else {
    confidence = "LIMITED";
    confidenceReasons.push("Limited strong sold inventory");
  }
  if (medianDist != null) {
    confidenceReasons.push(`Median distance ${medianDist.toFixed(1)} km`);
  }
  if (widenStage >= 2) {
    confidenceReasons.push(`Search expanded to stage ${widenStage}`);
  }

  return {
    version: CMA_JSON_VERSION,
    soldCompCount: sold.length,
    activeCompCount: active.length,
    conditionalCompCount: conditional.length,
    medianSoldPrice: valuation.actualMedian,
    medianPricePerSqft: valuation.medianPricePerSqft,
    observedSoldLow: valuation.actualLow,
    observedSoldHigh: valuation.actualHigh,
    actualMedianSoldPrice: valuation.actualMedian,
    adjustedMedianPrice: valuation.adjustedMedian,
    adjustedObservedLow: valuation.adjustedLow,
    adjustedObservedHigh: valuation.adjustedHigh,
    weightedIndicatedLow: valuation.indicatedLow,
    weightedIndicatedMid: valuation.indicatedMid,
    weightedIndicatedHigh: valuation.indicatedHigh,
    confidence,
    confidenceReasons,
    widenStage,
    marketContext:
      active.length + conditional.length > 0
        ? `${active.length} active and ${conditional.length} conditional listings provide competition context (not sold evidence).`
        : "Limited active/conditional competition in the selected set.",
    limitedInventory,
  };
}

export type FindAdvancedCompsResult = {
  subject: CmaSubjectSnapshot;
  selectedComps: CmaSelectedComp[];
  /** Ranked matches beyond the agent's selected count. Not written as selected. */
  alternates: CmaSelectedComp[];
  analysis: CmaAnalysis;
  candidateCount: number;
  expansionNote: string;
  summary: string;
};

export async function findAdvancedComps(input: {
  subjectMls: string;
  excludeMls?: string[];
  workspaceId: string;
}): Promise<FindAdvancedCompsResult | { error: string }> {
  const access = await resolveCmaMlsAccess(input.workspaceId);
  const listing = await prisma.listing.findUnique({
    where: { mlsNumber: input.subjectMls },
    include: {
      media: {
        select: { url: true, isPrimary: true },
        orderBy: { sortOrder: "asc" },
        take: 3,
      },
    },
  });
  if (!listing || !cmaStatusAllowed(listing.status, access)) {
    return { error: "Subject listing not found" };
  }
  return findAdvancedCompsFromSubject({
    subject: toSubjectSnapshot(listing as unknown as ListingRow),
    excludeMls: [input.subjectMls, ...(input.excludeMls ?? [])],
    workspaceId: input.workspaceId,
  });
}

/** Comparable search from a saved subject snapshot. Does not write MLS inventory. */
export async function findAdvancedCompsFromSubject(input: {
  subject: CmaSubjectSnapshot;
  excludeMls?: string[];
  criteria?: StudioCriteria;
  workspaceId: string;
}): Promise<FindAdvancedCompsResult | { error: string }> {
  const access = await resolveCmaMlsAccess(input.workspaceId);
  if (!access.canReadActive && !access.canReadSold) {
    return { error: "MLS inventory is not authorized for this workspace" };
  }
  const subject = input.subject;
  if (!Number.isFinite(subject.lat) || !Number.isFinite(subject.lng)) {
    return { error: "Subject location is required" };
  }
  const now = new Date();
  const types = relatedTypes(subject.propertyType);
  const excludedMls = [
    ...(subject.mlsNumber ? [subject.mlsNumber] : []),
    ...(input.excludeMls ?? []),
  ].filter((mls): mls is string => typeof mls === "string" && mls.length > 0);

  const saleWhere = (
    box: { south: number; north: number; west: number; east: number },
    status: Prisma.ListingWhereInput["status"],
    soldEvidence?: {
      soldPrice: Prisma.ListingWhereInput["soldPrice"];
      soldAt: Prisma.ListingWhereInput["soldAt"];
    },
  ): Prisma.ListingWhereInput => ({
    dataSource:
      process.env.STAGING_DATABASE_BRANCH_ID === "br-divine-base-axlbztal"
        ? { in: ["mls", "synthetic"] }
        : "mls",
    transactionType: "SALE",
    segment: { in: ["RESIDENTIAL", "COMMERCIAL"] },
    propertyType: { in: types },
    mlsNumber: { notIn: excludedMls },
    lat: { gte: box.south, lte: box.north },
    lng: { gte: box.west, lte: box.east },
    ...(subject.beds != null
      ? {
          beds: {
            gte: Math.max(subject.beds - 1.5, 0),
            lte: subject.beds + 1.5,
          },
        }
      : {}),
    status,
    ...soldEvidence,
  });

  let widenStage: number = CMA_ENGINE_CONFIG.passes[0]!.stage;
  let chosenSold: ListingRow[] = [];
  let chosenComp: ListingRow[] = [];
  let candidateCount = 0;
  let firstPassSold = 0;

  const passes = input.criteria
    ? studioPasses(input.criteria)
    : CMA_ENGINE_CONFIG.passes;
  const limits = resolveSelectionLimits(input.criteria);
  let winningPass = passes[0]!;
  const area = searchBox({
    boundary: input.criteria?.boundary,
    lat: subject.lat,
    lng: subject.lng,
    radiusKm: winningPass.maxKm,
  });
  if ("error" in area) return area;
  const polygon = area.polygon;
  for (const pass of passes) {
    widenStage = pass.stage;
    winningPass = pass;
    const bounds = soldWindow({
      now,
      maxSoldAgeDays: pass.maxSoldAgeDays,
      lat: subject.lat,
      lng: subject.lng,
      maxKm: pass.maxKm,
    });
    const box = polygon ? area.box : bounds.box;
    // Sold and competition are separate queries. A combined soldAt DESC
    // window is NULLS FIRST in Postgres and fills with active listings.
    // Each pass applies its own box and sold-date floor before the limit,
    // so recent distant sales cannot consume the local sold slots.
    const [soldRows, competitionRows] = await Promise.all([
      access.canReadSold
        ? prisma.listing.findMany({
            where: saleWhere(box, "SOLD", {
              soldPrice: { not: null, gt: 0 },
              soldAt: { not: null, gte: bounds.soldSince },
            }),
            include: {
              media: {
                select: { url: true, isPrimary: true },
                orderBy: { sortOrder: "asc" },
                take: 1,
              },
            },
            take: CMA_ENGINE_CONFIG.soldCandidateLimit,
            orderBy: [{ soldAt: "desc" }],
          })
        : Promise.resolve([]),
      access.canReadActive
        ? prisma.listing.findMany({
            where: saleWhere(box, {
              in: ["ACTIVE", "SOLD_CONDITIONAL"],
            }),
            include: {
              media: {
                select: { url: true, isPrimary: true },
                orderBy: { sortOrder: "asc" },
                take: 1,
              },
            },
            take: CMA_ENGINE_CONFIG.competitionCandidateLimit,
            orderBy: [{ updatedAtMls: "desc" }],
          })
        : Promise.resolve([]),
    ]);
    const deduped = dedupeByCivicSold([
      ...(soldRows as unknown as ListingRow[]),
      ...(competitionRows as unknown as ListingRow[]),
    ]);
    candidateCount = deduped.length;
    const filtered = deduped.filter((row) => {
      if (polygon && !pointInPolygon(row.lat, row.lng, polygon)) return false;
      return applyPassFilter(subject, row, pass, now, polygon != null);
    });
    chosenSold = filtered.filter(
      (r) => r.status === "SOLD" && r.soldPrice != null && r.soldPrice > 0,
    );
    chosenComp = filtered.filter(
      (r) => r.status === "ACTIVE" || r.status === "SOLD_CONDITIONAL",
    );
    if (widenStage === passes[0]!.stage) firstPassSold = chosenSold.length;
    if (chosenSold.length >= limits.soldLimit) break;
  }

  const rankedSold = chosenSold
    .map((row) => {
      const s = scoreCandidate(subject, row, now);
      return {
        mlsNumber: row.mlsNumber,
        source: "AUTO" as const,
        role: s.role,
        score: s.score,
        reasons: s.reasons,
        negativeReasons: s.negativeReasons,
        outlier: false,
        distanceKm: s.distanceKm,
        property: toCompProperty(row),
      } satisfies CmaSelectedComp;
    })
    .sort((a, b) => b.score - a.score || (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
  const rankedComp =
    limits.competitionLimit === 0
      ? []
      : chosenComp
          .map((row) => {
            const s = scoreCandidate(subject, row, now);
            return {
              mlsNumber: row.mlsNumber,
              source: "AUTO" as const,
              role: s.role,
              score: s.score,
              reasons: s.reasons,
              negativeReasons: s.negativeReasons,
              outlier: false,
              distanceKm: s.distanceKm,
              property: toCompProperty(row),
            } satisfies CmaSelectedComp;
          })
          .sort((a, b) => b.score - a.score || (a.distanceKm ?? 0) - (b.distanceKm ?? 0));

  const soldFlagged = flagOutliers(rankedSold.slice(0, limits.soldLimit));
  const scoredComp = rankedComp.slice(0, limits.competitionLimit);
  const alternates = [
    ...rankedSold.slice(limits.soldLimit, limits.soldLimit + 8),
    ...rankedComp.slice(limits.competitionLimit, limits.competitionLimit + 8),
  ];
  const selectedComps = [...soldFlagged, ...scoredComp];
  const expansionNote = boundaryNote({
    polygon: polygon != null,
    stage: winningPass.stage as 1 | 2 | 3,
    maxKm: winningPass.maxKm,
    maxSoldAgeDays: winningPass.maxSoldAgeDays,
    requested: limits.soldLimit,
    found: chosenSold.length,
    firstPassFound: firstPassSold,
    propertyType: subject.propertyType,
  });
  const analysis = {
    ...buildAnalysis(
      soldFlagged,
      scoredComp.filter((c) => c.role === "ACTIVE"),
      scoredComp.filter((c) => c.role === "CONDITIONAL"),
      widenStage,
    ),
    expansionNote,
  };

  const summaryParts = [
    analysis.limitedInventory
      ? "LIMITED COMPARABLE INVENTORY — search was expanded."
      : `Based on ${analysis.soldCompCount} sold comps`,
    analysis.medianSoldPrice != null
      ? `median sold ~$${analysis.medianSoldPrice.toLocaleString()}`
      : null,
    analysis.weightedIndicatedLow != null &&
    analysis.weightedIndicatedHigh != null
      ? `indicated range $${analysis.weightedIndicatedLow.toLocaleString()} – $${analysis.weightedIndicatedHigh.toLocaleString()}`
      : null,
    "Draft for agent review only — not a formal appraisal.",
  ].filter(Boolean);

  return {
    subject,
    selectedComps,
    alternates,
    analysis,
    candidateCount,
    expansionNote,
    summary: summaryParts.join(". "),
  };
}

/** Recompute analysis from an agent-edited selectedComps list. */
export function analyzeSelectedComps(
  items: CmaSelectedComp[],
  widenStage = 1,
): CmaAnalysis {
  const sold = items.filter((c) => c.role === "SOLD");
  const active = items.filter((c) => c.role === "ACTIVE");
  const conditional = items.filter((c) => c.role === "CONDITIONAL");
  return buildAnalysis(flagOutliers(sold), active, conditional, widenStage);
}

export { formatBedsPlusLabel, toSubjectSnapshot };
