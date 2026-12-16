/**
 * Stage 5.12B — shared CMA presentation DTO from saved report state.
 * Used by public HTML CMA and print/PDF — never re-runs find-comps.
 */

import { MLS_DISCLAIMER_TEXT } from "@/lib/compliance/mls-disclaimer-text";
import {
  parseCmaAnalysis,
  parseSelectedComps,
  parseSubjectSnapshot,
  type CmaAnalysis,
  type CmaSelectedComp,
  type CmaSubjectSnapshot,
} from "@/lib/cma/schema";
import { SITE_URL } from "@/lib/constants";
import { formatPrice } from "@/lib/listings/constants";
import { listingPhotoSrc } from "@/lib/listings/photo-src";
import {
  soldEvidencePrice,
  valuateSoldComparables,
} from "@/lib/cma/valuation";
import {
  POWERED_BY_HOUZZATPRO_LABEL,
  buildTenantFooterModel,
} from "@/lib/tenancy/platform-footer";
import type { WorkspaceBrandInternal } from "@/lib/tenancy/brand-dto";
import {
  clientSearchExplanation,
  distanceAwayLabel,
  lotMeasurementLabel,
} from "@/lib/cma/report-copy";

export const CMA_MARKET_DISCLAIMER =
  "Market analysis for discussion only — not a formal appraisal.";

export type CmaPresentationComp = {
  mlsNumber: string;
  role: "SOLD" | "ACTIVE" | "CONDITIONAL";
  source: "AUTO" | "AGENT";
  score: number;
  distanceKm: number | null;
  reasons: string[];
  negativeReasons: string[];
  outlier: boolean;
  outlierReason: string | null;
  photoUrl: string | null;
  addressLine: string;
  unitNumber: string | null;
  city: string;
  community: string | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  lotSizeArea: string | null;
  lotSizeUnits: string | null;
  garageType: string | null;
  parkingSpaces: number | null;
  maintenanceFee: number | null;
  listPrice: number;
  soldPrice: number | null;
  soldAt: string | null;
  daysOnMarket: number;
  pricePerSqft: number | null;
  matchExplanation: string;
  adjustmentAmount: number | null;
  adjustmentReason: string | null;
  adjustedPrice: number | null;
  brokerageName: string | null;
};

export type CmaPresentationField = {
  label: string;
  value: string;
};

export type CmaPresentationDto = {
  reportId: string;
  preparedAt: string;
  preparedForName: string | null;
  subject: {
    addressLine: string;
    unitNumber: string | null;
    city: string;
    community: string | null;
    postalCode: string | null;
    propertyType: string;
    photoUrl: string | null;
    photos: string[];
    fields: CmaPresentationField[];
    beds: number | null;
    baths: number | null;
    sqft: number | null;
    listPrice: number | null;
  };
  searchCriteria: string | null;
  analysis: {
    soldCompCount: number;
    activeCompCount: number;
    conditionalCompCount: number;
    medianSoldPrice: number | null;
    actualLow: number | null;
    actualHigh: number | null;
    adjustedMedian: number | null;
    adjustedLow: number | null;
    adjustedHigh: number | null;
    medianPricePerSqft: number | null;
    observedSoldLow: number | null;
    observedSoldHigh: number | null;
    indicatedLow: number | null;
    indicatedMid: number | null;
    indicatedHigh: number | null;
    confidence: string;
    confidenceReasons: string[];
    marketContext: string;
    limitedInventory: boolean;
    searchWidened: boolean;
  } | null;
  soldComps: CmaPresentationComp[];
  competitionComps: CmaPresentationComp[];
  comparisonRows: Array<{
    label: string;
    subject: string;
    comps: string[];
  }>;
  recommendation: {
    listPrice: number | null;
    note: string | null;
    narrative: string | null;
    summary: string;
  };
  brand: {
    displayName: string;
    logoUrl: string | null;
    brokerageName: string | null;
    brokerageLogoUrl: string | null;
    website: string | null;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
  };
  agent: {
    name: string;
    designation: string | null;
    email: string | null;
    phone: string | null;
    photoUrl: string | null;
    website: string | null;
  };
  disclaimer: string;
  mlsDisclaimer: string;
  platformCredit: string;
  photoNotice: string | null;
  /** Synthetic inventory. Real MLS reports leave this false. */
  testDocument: boolean;
};

function absUrl(url: string | null | undefined, origin: string): string | null {
  const src = listingPhotoSrc(url) ?? (url?.trim() || null);
  if (!src) return null;
  if (/^https?:\/\//i.test(src)) return src;
  if (src.startsWith("data:image/")) return src;
  if (src.startsWith("/")) {
    return `${origin.replace(/\/$/, "")}${src}`;
  }
  return null;
}

function money(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return formatPrice(n);
}

function isCondoLike(propertyType: string): boolean {
  return (
    propertyType === "CONDO_APT" ||
    propertyType === "CONDO_TOWNHOUSE" ||
    propertyType.toLowerCase().includes("condo")
  );
}

function pricePerSqft(
  price: number | null | undefined,
  sqft: number | null | undefined,
): number | null {
  if (price == null || sqft == null || sqft <= 0) return null;
  return Math.round(price / sqft);
}

function subjectFields(subject: CmaSubjectSnapshot): CmaPresentationField[] {
  const condo = isCondoLike(subject.propertyType);
  const fields: CmaPresentationField[] = [
    { label: "Beds", value: subject.beds == null ? "Not recorded" : String(subject.beds) },
    { label: "Baths", value: subject.baths == null ? "Not recorded" : String(subject.baths) },
  ];
  if (subject.sqft != null) {
    fields.push({ label: "Sqft", value: subject.sqft.toLocaleString("en-CA") });
  } else if (subject.livingAreaRange) {
    fields.push({ label: "Living area", value: subject.livingAreaRange });
  }
  if (!condo) {
    fields.push({
      label: "Lot",
      value: lotMeasurementLabel(subject.lotSizeArea, subject.lotSizeUnits),
    });
  }
  if (subject.garageType) {
    fields.push({ label: "Garage", value: subject.garageType });
  }
  if (subject.parkingSpaces != null) {
    fields.push({
      label: condo ? "Parking" : "Parking spaces",
      value: String(subject.parkingSpaces),
    });
  }
  fields.push({ label: "Property type", value: subject.propertyType });
  if (subject.taxes != null) {
    fields.push({ label: "Taxes", value: money(subject.taxes) });
  }
  if (condo && subject.maintenanceFee != null) {
    fields.push({
      label: "Condo / maintenance fee",
      value: money(subject.maintenanceFee),
    });
  }
  if (subject.yearBuilt != null) {
    fields.push({ label: "Year built", value: String(subject.yearBuilt) });
  }
  return fields;
}

function mapComp(
  c: CmaSelectedComp,
  origin: string,
): CmaPresentationComp {
  const soldEvidence =
    c.role === "SOLD" && c.property.soldPrice != null && c.property.soldPrice > 0
      ? c.property.soldPrice
      : null;
  const pps = pricePerSqft(soldEvidence, c.property.sqft);
  const distanceLabel =
    c.distanceKm != null && Number.isFinite(c.distanceKm)
      ? distanceAwayLabel(c.distanceKm)
      : null;
  let distanceUsed = false;
  const matchParts = c.reasons.slice(0, 4).flatMap((reason) => {
    if (/\bkm away\b/i.test(reason)) {
      if (!distanceLabel || distanceUsed) return [];
      distanceUsed = true;
      return [distanceLabel];
    }
    return [reason];
  });
  const missingFacts = c.negativeReasons.filter((reason) =>
    reason.includes("was not recorded"),
  );
  const differences = c.negativeReasons.filter(
    (reason) => !reason.includes("was not recorded"),
  );
  if (differences.length) {
    matchParts.push(`Differs: ${differences.slice(0, 2).join("; ")}`);
  }
  if (missingFacts.length) {
    matchParts.push(missingFacts.slice(0, 2).join("; "));
  }
  return {
    mlsNumber: c.mlsNumber,
    role: c.role,
    source: c.source,
    score: c.score,
    distanceKm: c.distanceKm,
    reasons: c.reasons,
    negativeReasons: c.negativeReasons,
    outlier: c.outlier,
    outlierReason: c.outlierReason ?? null,
    photoUrl: absUrl(c.property.coverImageUrl, origin),
    addressLine: c.property.addressLine,
    unitNumber: c.property.unitNumber,
    city: c.property.city,
    community: c.property.community,
    beds: c.property.beds,
    baths: c.property.baths,
    sqft: c.property.sqft,
    lotSizeArea: c.property.lotSizeArea ?? null,
    lotSizeUnits: c.property.lotSizeUnits ?? null,
    garageType: c.property.garageType ?? null,
    parkingSpaces: c.property.parkingSpaces,
    maintenanceFee: c.property.maintenanceFee,
    listPrice: c.property.listPrice,
    soldPrice: c.property.soldPrice,
    soldAt: c.property.soldAt,
    daysOnMarket: c.property.daysOnMarket,
    pricePerSqft: pps,
    matchExplanation: matchParts.join(" · ") || "Selected comparable",
    adjustmentAmount: c.adjustmentAmount ?? null,
    adjustmentReason: c.adjustmentReason ?? null,
    adjustedPrice: soldEvidencePrice(c),
    brokerageName:
      c.source === "AGENT" ? null : c.property.brokerageName?.trim() || null,
  };
}

function comparisonRows(
  subject: CmaSubjectSnapshot,
  sold: CmaPresentationComp[],
): CmaPresentationDto["comparisonRows"] {
  const condo = isCondoLike(subject.propertyType);
  const labels: Array<{
    label: string;
    subject: string;
    pick: (c: CmaPresentationComp) => string;
  }> = [
    {
      label: "Beds",
      subject: subject.beds == null ? "Not recorded" : String(subject.beds),
      pick: (c) => (c.beds == null ? "Not recorded" : String(c.beds)),
    },
    {
      label: "Bathrooms",
      subject: subject.baths == null ? "Not recorded" : String(subject.baths),
      pick: (c) => (c.baths == null ? "Not recorded" : String(c.baths)),
    },
    {
      label: "Living Area (sqft)",
      subject:
        subject.sqft != null
          ? subject.sqft.toLocaleString("en-CA")
          : subject.livingAreaRange ?? "—",
      pick: (c) =>
        c.sqft != null ? c.sqft.toLocaleString("en-CA") : "—",
    },
  ];
  if (!condo) {
    labels.push({
      label: "Lot",
      subject: lotMeasurementLabel(subject.lotSizeArea, subject.lotSizeUnits),
      pick: (c) => lotMeasurementLabel(c.lotSizeArea, c.lotSizeUnits),
    });
  } else {
    labels.push({
      label: "Maint. fee",
      subject:
        subject.maintenanceFee != null ? money(subject.maintenanceFee) : "—",
      pick: (c) =>
        c.maintenanceFee != null ? money(c.maintenanceFee) : "—",
    });
  }
  if (subject.listPrice != null) {
    labels.push({
      label: "Asking price",
      subject: money(subject.listPrice),
      pick: (c) => (c.listPrice > 0 ? money(c.listPrice) : "—"),
    });
  }
  labels.push(
    {
      label: "Sold price",
      subject: "—",
      pick: (c) =>
        c.soldPrice != null && c.soldPrice > 0
          ? money(c.soldPrice)
          : "Sold price unavailable",
    },
    {
      label: "Adjustment",
      subject: "—",
      pick: (c) =>
        c.adjustmentAmount != null && (c.adjustmentReason?.trim().length ?? 0) >= 3
          ? money(c.adjustmentAmount)
          : "—",
    },
    {
      label: "Adjusted price",
      subject: "—",
      pick: (c) => (c.adjustedPrice != null ? money(c.adjustedPrice) : "—"),
    },
  );
  return labels.map((row) => ({
    label: row.label,
    subject: row.subject,
    comps: sold.map(row.pick),
  }));
}

function searchCriteria(
  subject: CmaSubjectSnapshot,
  widened: boolean,
  expansionNote?: string | null,
): string | null {
  const session = subject.studioSession;
  const expansion = widened
    ? "The search was widened."
    : "The search was not widened.";
  const fallback = !session
    ? widened
      ? expansion
      : null
    : `${
        session.searchMode === "polygon"
          ? `Inside the drawn search area, ${session.ring.length} points`
          : `Within ${session.radiusKm} km`
      }. Sold homes from the last ${session.soldAgeDays} days. ${expansion}`;
  const raw = expansionNote ?? fallback;
  return raw ? clientSearchExplanation(raw) : null;
}

export type BuildCmaPresentationInput = {
  report: {
    id: string;
    createdAt: Date;
    subjectAddress: string | null;
    city: string;
    community: string | null;
    summary: string;
    recommendedListPrice: number | null;
    recommendationNote: string | null;
    narrative: string | null;
    subjectSnapshot: unknown;
    selectedComps: unknown;
    analysis: unknown;
  };
  brand: WorkspaceBrandInternal;
  agent: {
    name: string | null;
    email: string | null;
    phone: string | null;
    designation?: string | null;
    photoUrl?: string | null;
    website?: string | null;
  };
  brokerageName?: string | null;
  website?: string | null;
  preparedForName?: string | null;
  /** Optional subject photo (canonical listing URL); never invents comps. */
  subjectPhotoUrl?: string | null;
  subjectPhotoUrls?: string[];
  siteOrigin?: string;
  photoNotice?: string | null;
  testDocument?: boolean;
  /** Resolved CMA colour. Website branding stays on brand.colors. */
  reportColor?: string | null;
};

export function buildCmaPresentationDto(
  input: BuildCmaPresentationInput,
): CmaPresentationDto {
  const origin = input.siteOrigin ?? SITE_URL;
  const subjectSnap = parseSubjectSnapshot(input.report.subjectSnapshot);
  const compsDoc = parseSelectedComps(input.report.selectedComps);
  const analysis = parseCmaAnalysis(input.report.analysis);

  const fallbackSubject: CmaSubjectSnapshot = subjectSnap ?? {
    version: 1,
    mlsNumber: null,
    addressLine: input.report.subjectAddress ?? input.report.city,
    unitNumber: null,
    city: input.report.city,
    community: input.report.community,
    postalCode: null,
    propertyType: "UNKNOWN",
    beds: 0,
    baths: 0,
    sqft: null,
    livingAreaRange: null,
    parkingSpaces: null,
    yearBuilt: null,
    taxes: null,
    maintenanceFee: null,
    listPrice: null,
    lat: 0,
    lng: 0,
  };

  const soldRaw =
    compsDoc?.items.filter((c) => c.role === "SOLD") ?? [];
  const competitionRaw =
    compsDoc?.items.filter(
      (c) => c.role === "ACTIVE" || c.role === "CONDITIONAL",
    ) ?? [];

  const soldComps = soldRaw.map((c) => mapComp(c, origin));
  const competitionComps = competitionRaw.map((c) => mapComp(c, origin));
  const live = valuateSoldComparables(soldRaw);
  const frozenActual = analysis?.actualMedianSoldPrice !== undefined;
  const searchWidened = (analysis?.widenStage ?? 0) >= 2;

  const footer = buildTenantFooterModel(input.brand);

  return {
    reportId: input.report.id,
    preparedAt: input.report.createdAt.toLocaleDateString("en-CA", {
      year: "numeric",
      month: "long",
      day: "numeric",
    }),
    preparedForName: input.preparedForName?.trim() || null,
    subject: {
      addressLine: fallbackSubject.addressLine,
      unitNumber: fallbackSubject.unitNumber,
      city: fallbackSubject.city,
      community: fallbackSubject.community,
      postalCode: fallbackSubject.postalCode,
      propertyType: fallbackSubject.propertyType,
      photoUrl: (input.subjectPhotoUrls ?? []).find((url) => url.trim()) ?? absUrl(input.subjectPhotoUrl, origin),
      photos: (input.subjectPhotoUrls ?? []).filter((url) => url.trim()),
      fields: subjectFields(fallbackSubject),
      beds: fallbackSubject.beds,
      baths: fallbackSubject.baths,
      sqft: fallbackSubject.sqft,
      listPrice: fallbackSubject.listPrice,
    },
    searchCriteria: searchCriteria(
      fallbackSubject,
      searchWidened,
      analysis?.expansionNote,
    ),
    analysis: {
      soldCompCount: analysis?.soldCompCount ?? live.soldCount,
      activeCompCount:
        analysis?.activeCompCount ??
        competitionRaw.filter((comp) => comp.role === "ACTIVE").length,
      conditionalCompCount:
        analysis?.conditionalCompCount ??
        competitionRaw.filter((comp) => comp.role === "CONDITIONAL").length,
      medianSoldPrice: frozenActual
        ? (analysis?.actualMedianSoldPrice ?? null)
        : live.actualMedian,
      actualLow: frozenActual ? (analysis?.observedSoldLow ?? null) : live.actualLow,
      actualHigh: frozenActual ? (analysis?.observedSoldHigh ?? null) : live.actualHigh,
      adjustedMedian: frozenActual
        ? (analysis?.adjustedMedianPrice ?? live.adjustedMedian)
        : live.adjustedMedian,
      adjustedLow: frozenActual
        ? (analysis?.adjustedObservedLow ?? live.adjustedLow)
        : live.adjustedLow,
      adjustedHigh: frozenActual
        ? (analysis?.adjustedObservedHigh ?? live.adjustedHigh)
        : live.adjustedHigh,
      medianPricePerSqft: frozenActual
        ? (analysis?.medianPricePerSqft ?? null)
        : live.medianPricePerSqft,
      observedSoldLow: frozenActual
        ? (analysis?.observedSoldLow ?? null)
        : live.actualLow,
      observedSoldHigh: frozenActual
        ? (analysis?.observedSoldHigh ?? null)
        : live.actualHigh,
      indicatedLow: analysis?.weightedIndicatedLow ?? (analysis ? null : live.indicatedLow),
      indicatedMid: analysis?.weightedIndicatedMid ?? (analysis ? null : live.indicatedMid),
      indicatedHigh: analysis?.weightedIndicatedHigh ?? (analysis ? null : live.indicatedHigh),
      confidence:
        live.quality === "INSUFFICIENT" || live.quality === "LIMITED"
          ? live.quality
          : (analysis?.confidence ?? live.quality),
      confidenceReasons: analysis?.confidenceReasons ?? [],
      marketContext:
        analysis?.marketContext ??
        (competitionRaw.length > 0
          ? "Current listings are competition context, not sold evidence."
          : "No current competition was selected."),
      limitedInventory:
        analysis?.limitedInventory ??
        (live.quality !== "HIGH" && live.quality !== "GOOD"),
      searchWidened,
    },
    soldComps,
    competitionComps,
    comparisonRows: comparisonRows(fallbackSubject, soldComps),
    recommendation: {
      listPrice: input.report.recommendedListPrice,
      note: input.report.recommendationNote,
      narrative: input.report.narrative,
      summary: input.report.summary,
    },
    brand: {
      displayName: input.brand.displayName,
      logoUrl: absUrl(input.brand.logoUrl, origin),
      brokerageName: input.brokerageName?.trim() || null,
      brokerageLogoUrl: absUrl(input.brand.brokerageLogoUrl, origin),
      website: input.website?.trim() || null,
      primaryColor: input.reportColor?.trim() || input.brand.colors.primary,
      secondaryColor: input.brand.colors.secondary,
      accentColor: input.brand.colors.accent,
    },
    agent: {
      name: input.agent.name?.trim() || input.agent.email || "Agent",
      designation: input.agent.designation?.trim() || null,
      email: input.agent.email,
      phone: input.agent.phone,
      photoUrl: absUrl(input.agent.photoUrl, origin),
      website: input.agent.website?.trim() || null,
    },
    disclaimer: CMA_MARKET_DISCLAIMER,
    mlsDisclaimer: MLS_DISCLAIMER_TEXT,
    platformCredit: footer.platformCredit.label || POWERED_BY_HOUZZATPRO_LABEL,
    photoNotice: input.photoNotice?.trim() || null,
    testDocument: input.testDocument === true,
  };
}

/** True when saved snapshots are complete enough for PDF/print. */
export function hasSavedCmaPresentationEvidence(report: {
  subjectSnapshot: unknown;
  selectedComps: unknown;
  analysis: unknown;
}): boolean {
  return Boolean(
    parseSubjectSnapshot(report.subjectSnapshot) &&
      parseSelectedComps(report.selectedComps) &&
      parseCmaAnalysis(report.analysis),
  );
}

export function assertAnalysisFromSaved(
  analysis: CmaAnalysis | null,
): asserts analysis is CmaAnalysis {
  if (!analysis) {
    throw new Error("CMA analysis snapshot missing");
  }
}
