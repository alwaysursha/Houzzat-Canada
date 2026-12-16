/**
 * Stage 5.12A — Advanced CMA JSON contracts (versioned + Zod).
 */

import { z } from "zod";

export const CMA_JSON_VERSION = 1 as const;

export const cmaCompSourceSchema = z.enum(["AUTO", "AGENT"]);
export const cmaCompRoleSchema = z.enum(["SOLD", "ACTIVE", "CONDITIONAL"]);
export const cmaConfidenceSchema = z.enum([
  "HIGH",
  "GOOD",
  "LIMITED",
]);

export const cmaStudioSessionSchema = z.object({
  step: z.number().int().min(0).max(6),
  searchMode: z.enum(["radius", "polygon"]),
  radiusKm: z.number().min(0.5).max(12),
  soldAgeDays: z.number().int().min(30).max(365),
  expand: z.boolean(),
  ring: z.array(z.object({ lat: z.number(), lng: z.number() })).max(40),
});

export type CmaStudioSession = z.infer<typeof cmaStudioSessionSchema>;

export const cmaSubjectSnapshotSchema = z.object({
  version: z.literal(CMA_JSON_VERSION),
  mlsNumber: z.string().nullable(),
  addressLine: z.string(),
  unitNumber: z.string().nullable(),
  city: z.string(),
  community: z.string().nullable(),
  postalCode: z.string().nullable(),
  propertyType: z.string(),
  beds: z.number().nullable(),
  baths: z.number().nullable(),
  sqft: z.number().nullable(),
  livingAreaRange: z.string().nullable(),
  parkingSpaces: z.number().nullable(),
  yearBuilt: z.number().nullable(),
  taxes: z.number().nullable(),
  maintenanceFee: z.number().nullable(),
  listPrice: z.number().nullable(),
  lat: z.number(),
  lng: z.number(),
  lotSizeArea: z.string().nullable().optional(),
  lotSizeUnits: z.string().nullable().optional(),
  garageType: z.string().nullable().optional(),
  architecturalStyle: z.array(z.string()).optional(),
  /** Agent-observed features. Absent means unknown, not “none.” */
  features: z.string().max(500).nullable().optional(),
  conditionNote: z.string().max(500).nullable().optional(),
  agentNotes: z.string().max(2000).nullable().optional(),
  origin: z.enum(["MLS", "HISTORICAL", "MANUAL"]).optional(),
  province: z.string().optional(),
  coverImageUrl: z.string().optional(),
  shareExpiresAt: z.string().datetime().optional(),
  /** Printed personalization. Not an authorization decision. */
  recipientName: z.string().max(120).nullable().optional(),
  /**
   * Server-written invitation. Ordinary client snapshot edits must not replace it.
   */
  shareGrant: z
    .object({
      recipientUserId: z.string().min(1).max(128),
      leadId: z.string().min(1).max(128),
      expiresAt: z.string().datetime(),
      viewedAt: z.string().datetime().optional(),
    })
    .optional(),
  photos: z
    .array(
      z.object({
        id: z.string().min(8).max(64),
        objectKey: z.string().min(8).max(240),
        width: z.number().int().positive(),
        height: z.number().int().positive(),
        cover: z.boolean(),
      }),
    )
    .max(12)
    .optional(),
  /**
   * Frozen copy of the last delivered revision. Absent on older reports,
   * which keep rendering their saved fields. The agent's live draft stays
   * in the report columns and is not replaced by this object.
   */
  publishedRevision: z.unknown().optional(),
  /** Agent workspace progress. Not part of the public delivered snapshot. */
  studioSession: cmaStudioSessionSchema.optional(),
  /**
   * Colour chosen for this report. Absent on older reports.
   * A later change to the agent's default does not replace this value.
   */
  reportAppearance: z
    .object({
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    })
    .optional(),
});

export type CmaSubjectSnapshot = z.infer<typeof cmaSubjectSnapshotSchema>;

export const cmaCompPropertySnapshotSchema = z.object({
  addressLine: z.string(),
  unitNumber: z.string().nullable(),
  city: z.string(),
  community: z.string().nullable(),
  postalCode: z.string().nullable(),
  propertyType: z.string(),
  beds: z.number().nullable(),
  baths: z.number().nullable(),
  sqft: z.number().nullable(),
  livingAreaRange: z.string().nullable(),
  parkingSpaces: z.number().nullable(),
  yearBuilt: z.number().nullable(),
  maintenanceFee: z.number().nullable(),
  listPrice: z.number(),
  soldPrice: z.number().nullable(),
  soldAt: z.string().nullable(),
  listedAt: z.string().nullable(),
  daysOnMarket: z.number(),
  status: z.string(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  coverImageUrl: z.string().nullable().optional(),
  lotSizeArea: z.string().nullable().optional(),
  /** Verified lot unit from the listing record. Absent when the unit was not stored. */
  lotSizeUnits: z.string().nullable().optional(),
  garageType: z.string().nullable().optional(),
  /** Listing brokerage on the MLS row. Absent on older saved comparables. */
  brokerageName: z.string().nullable().optional(),
});

export const cmaSelectedCompSchema = z.object({
  mlsNumber: z.string().min(1),
  source: cmaCompSourceSchema,
  role: cmaCompRoleSchema,
  score: z.number().min(0).max(100),
  reasons: z.array(z.string()),
  negativeReasons: z.array(z.string()).default([]),
  outlier: z.boolean().default(false),
  outlierReason: z.string().nullable().optional(),
  distanceKm: z.number().nullable(),
  adjustmentAmount: z.number().int().optional(),
  adjustmentReason: z.string().max(400).optional(),
  property: cmaCompPropertySnapshotSchema,
});

export type CmaSelectedComp = z.infer<typeof cmaSelectedCompSchema>;

export const cmaSelectedCompsSchema = z.object({
  version: z.literal(CMA_JSON_VERSION),
  items: z.array(cmaSelectedCompSchema),
});

export type CmaSelectedCompsDoc = z.infer<typeof cmaSelectedCompsSchema>;

export const cmaAnalysisSchema = z.object({
  version: z.literal(CMA_JSON_VERSION),
  soldCompCount: z.number().int().nonnegative(),
  activeCompCount: z.number().int().nonnegative(),
  conditionalCompCount: z.number().int().nonnegative(),
  medianSoldPrice: z.number().nullable(),
  medianPricePerSqft: z.number().nullable(),
  observedSoldLow: z.number().nullable(),
  observedSoldHigh: z.number().nullable(),
  /**
   * Explicit actual and adjusted series. Optional so reports saved before
   * the split still parse. Older medianSoldPrice values mixed the two.
   */
  actualMedianSoldPrice: z.number().nullable().optional(),
  adjustedMedianPrice: z.number().nullable().optional(),
  adjustedObservedLow: z.number().nullable().optional(),
  adjustedObservedHigh: z.number().nullable().optional(),
  weightedIndicatedLow: z.number().nullable(),
  weightedIndicatedMid: z.number().nullable(),
  weightedIndicatedHigh: z.number().nullable(),
  confidence: cmaConfidenceSchema,
  confidenceReasons: z.array(z.string()),
  widenStage: z.number().int().min(0).max(3),
  /** Why the last permitted search stage stopped. Older reports omit it. */
  expansionNote: z.string().optional(),
  marketContext: z.string(),
  limitedInventory: z.boolean(),
});

export type CmaAnalysis = z.infer<typeof cmaAnalysisSchema>;

export function parseSubjectSnapshot(raw: unknown): CmaSubjectSnapshot | null {
  const parsed = cmaSubjectSnapshotSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseSelectedComps(raw: unknown): CmaSelectedCompsDoc | null {
  const parsed = cmaSelectedCompsSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseCmaAnalysis(raw: unknown): CmaAnalysis | null {
  const parsed = cmaAnalysisSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
