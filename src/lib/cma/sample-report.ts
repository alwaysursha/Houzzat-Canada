/**
 * Synthetic CMA fixtures for staging samples and regression tests.
 * These records are not written to a tenant or customer database.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { buildCmaPresentationDto, type CmaPresentationDto } from "@/lib/cma/presentation";
import { buildNeutralTenantBrand } from "@/lib/tenancy/neutral-tenant-brand";

export const SAMPLE_THEME_IDS = [
  "emerald",
  "navy",
  "charcoal",
  "burgundy",
  "royal",
  "sage",
  "light",
  "missing-logo",
  "missing-portrait",
  "long-name",
  "horizontal-logo",
  "square-logo",
] as const;

export type SampleThemeId = (typeof SAMPLE_THEME_IDS)[number];

type ThemeSpec = {
  displayName: string;
  primary: string;
  secondary: string;
  logo: "none" | "wide" | "square";
  portrait: boolean;
};

const THEMES: Record<SampleThemeId, ThemeSpec> = {
  emerald: {
    displayName: "Northshore Advisory",
    primary: "#0F6E56",
    secondary: "#1C1917",
    logo: "wide",
    portrait: true,
  },
  navy: {
    displayName: "Lakeside Partners",
    primary: "#1E3A5F",
    secondary: "#B0893E",
    logo: "wide",
    portrait: true,
  },
  charcoal: {
    displayName: "Harbour and Company",
    primary: "#292524",
    secondary: "#78716C",
    logo: "square",
    portrait: true,
  },
  burgundy: {
    displayName: "Redoak Realty",
    primary: "#7A2E3A",
    secondary: "#1C1917",
    logo: "wide",
    portrait: true,
  },
  royal: {
    displayName: "Kingsway Residential",
    primary: "#1D4ED8",
    secondary: "#1E3A8A",
    logo: "wide",
    portrait: true,
  },
  sage: {
    displayName: "Meadow Lane",
    primary: "#A3B18A",
    secondary: "#3F4F3A",
    logo: "wide",
    portrait: true,
  },
  light: {
    displayName: "Pale Studio",
    primary: "#F4F1EA",
    secondary: "#E7E5E4",
    logo: "wide",
    portrait: true,
  },
  "missing-logo": {
    displayName: "Wordmark Only",
    primary: "#1C1917",
    secondary: "#57534E",
    logo: "none",
    portrait: true,
  },
  "missing-portrait": {
    displayName: "No Portrait Realty",
    primary: "#1C1917",
    secondary: "#57534E",
    logo: "wide",
    portrait: false,
  },
  "long-name": {
    displayName:
      "The Very Long Synthetic Advisory Group of Stagingville and Surrounding Communities",
    primary: "#1C1917",
    secondary: "#57534E",
    logo: "wide",
    portrait: true,
  },
  "horizontal-logo": {
    displayName: "Wide Mark Realty",
    primary: "#1C1917",
    secondary: "#57534E",
    logo: "wide",
    portrait: true,
  },
  "square-logo": {
    displayName: "Square Mark Realty",
    primary: "#1C1917",
    secondary: "#57534E",
    logo: "square",
    portrait: true,
  },
};

function pngDataUrl(width: number, height: number, hex: string): string {
  const pixel = Buffer.from([
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ]);
  const scan = Buffer.concat([
    Buffer.from([0]),
    Buffer.concat(Array.from({ length: width }, () => pixel)),
  ]);
  const image = Buffer.concat(Array.from({ length: height }, () => scan));
  const compressed = deflateSync(image);
  const chunk = (tag: string, data: Buffer) => {
    const type = Buffer.from(tag);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
    return Buffer.concat([length, type, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", compressed),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

function logoDataUrl(kind: "wide" | "square", color: string): string {
  return pngDataUrl(kind === "wide" ? 240 : 80, kind === "wide" ? 48 : 80, color);
}

function portraitDataUrl(): string {
  return pngDataUrl(80, 80, "#d6d3d1");
}

const DEMO_PHOTO_NOTICE =
  "Demonstration photographs. These images are synthetic and are not MLS photographs.";

function demoJpeg(name: string): string {
  const bytes = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "sample-photos", name),
  );
  return `data:image/jpeg;base64,${bytes.toString("base64")}`;
}

function loadDemoPhotos() {
  return {
    exterior: demoJpeg("exterior.jpg"),
    living: demoJpeg("living.jpg"),
    kitchen: demoJpeg("kitchen.jpg"),
    primary: demoJpeg("primary.jpg"),
    dining: demoJpeg("dining.jpg"),
    compNear: demoJpeg("comp-near.jpg"),
    compMid: demoJpeg("comp-mid.jpg"),
    compActive: demoJpeg("comp-active.jpg"),
    logo: demoJpeg("logo.jpg"),
    portrait: demoJpeg("portrait.jpg"),
  };
}

function soldComp(input: {
  mlsNumber: string;
  address: string;
  soldPrice: number;
  listPrice: number;
  adjustmentAmount: number;
  adjustmentReason: string;
  sqft: number;
  cover?: string | null;
}) {
  return {
    mlsNumber: input.mlsNumber,
    source: "AUTO" as const,
    role: "SOLD" as const,
    score: 80,
    reasons: ["Similar detached house"],
    negativeReasons: [] as string[],
    outlier: false,
    distanceKm: 0.4,
    adjustmentAmount: input.adjustmentAmount,
    adjustmentReason: input.adjustmentReason,
    property: {
      addressLine: input.address,
      unitNumber: null,
      city: "Stagingville",
      community: null,
      postalCode: null,
      propertyType: "DETACHED",
      beds: 4,
      baths: 3,
      sqft: input.sqft,
      livingAreaRange: null,
      parkingSpaces: 2,
      yearBuilt: 2004,
      maintenanceFee: null,
      listPrice: input.listPrice,
      soldPrice: input.soldPrice,
      soldAt: "2026-11-01T00:00:00.000Z",
      listedAt: "2026-10-01T00:00:00.000Z",
      daysOnMarket: 21,
      status: "SOLD",
      lat: 43.703,
      lng: -79.401,
      coverImageUrl: input.cover ?? null,
      lotSizeArea: "30 x 110",
      garageType: "Attached",
    },
  };
}

export function isSampleThemeId(value: string): value is SampleThemeId {
  return (SAMPLE_THEME_IDS as readonly string[]).includes(value);
}

export function buildSamplePresentation(
  themeId: SampleThemeId,
  options?: {
    propertyType?: string;
    soldCount?: number;
    photos?: string[];
    illustrated?: boolean;
  },
): CmaPresentationDto {
  const theme = THEMES[themeId];
  const brand = buildNeutralTenantBrand("synthetic-sample", theme.displayName);
  brand.colors = {
    ...brand.colors,
    primary: theme.primary,
    secondary: theme.secondary,
    accent: theme.secondary,
  };
  const demo = options?.illustrated ? loadDemoPhotos() : null;
  brand.logoUrl =
    theme.logo === "none"
      ? null
      : (demo?.logo ?? logoDataUrl(theme.logo, theme.primary));
  const pair = [
    soldComp({
      mlsNumber: "SYN-DET-SOLD-NEAR",
      address: "10 Synthetic Court",
      soldPrice: 1_050_000,
      listPrice: 1_099_000,
      adjustmentAmount: 15_000,
      adjustmentReason: "Larger lot",
      sqft: 2300,
      cover: demo?.compNear ?? null,
    }),
    soldComp({
      mlsNumber: "SYN-DET-SOLD-MID",
      address: "80 Synthetic Road",
      soldPrice: 960_000,
      listPrice: 989_000,
      adjustmentAmount: -10_000,
      adjustmentReason: "Smaller living area",
      sqft: 2000,
      cover: demo?.compMid ?? null,
    }),
  ];
  const soldCount = options?.soldCount ?? 2;
  const sold = Array.from({ length: soldCount }, (_, index) => {
    const existing = pair[index];
    if (existing) return existing;
    return soldComp({
      mlsNumber: `SYN-EXTRA-${index}`,
      address: `${index + 1} Extra Court`,
      soldPrice: 900_000 + index * 10_000,
      listPrice: 940_000 + index * 10_000,
      adjustmentAmount: 0,
      adjustmentReason: "",
      sqft: 2100,
    });
  });
  const active = {
    ...soldComp({
      mlsNumber: "SYN-DET-ACTIVE-NEAR",
      address: "18 Synthetic Court",
      soldPrice: 1,
      listPrice: 1_120_000,
      adjustmentAmount: 0,
      adjustmentReason: "",
      sqft: 2200,
    }),
    role: "ACTIVE" as const,
    adjustmentAmount: undefined,
    adjustmentReason: undefined,
    property: {
      ...soldComp({
        mlsNumber: "SYN-DET-ACTIVE-NEAR",
        address: "18 Synthetic Court",
        soldPrice: 1,
        listPrice: 1_120_000,
        adjustmentAmount: 0,
        adjustmentReason: "",
        sqft: 2200,
      }).property,
      soldPrice: null,
      status: "ACTIVE",
      coverImageUrl: demo?.compActive ?? null,
    },
  };
  return buildCmaPresentationDto({
    report: {
      id: "synthetic-sample",
      createdAt: new Date("2026-12-14T18:00:00.000Z"),
      subjectAddress: "24 Sold Evidence Court",
      city: "Stagingville",
      community: null,
      summary: "Synthetic comparable market analysis.",
      recommendedListPrice: 1_025_000,
      recommendationNote:
        "Between the two sold comparables after lot and size adjustments.",
      narrative: null,
      subjectSnapshot: {
        version: 1,
        mlsNumber: null,
        addressLine: "24 Sold Evidence Court",
        unitNumber: null,
        city: "Stagingville",
        community: null,
        postalCode: null,
        propertyType: options?.propertyType ?? "DETACHED",
        beds: 4,
        baths: 3,
        sqft: 2200,
        livingAreaRange: null,
        parkingSpaces: 2,
        yearBuilt: 2001,
        taxes: null,
        maintenanceFee: options?.propertyType === "CONDO_APT" ? 640 : null,
        listPrice: null,
        lat: 43.702,
        lng: -79.4002,
        lotSizeArea: options?.propertyType === "CONDO_APT" ? null : "40 x 120",
        garageType: "Attached",
        origin: "MANUAL",
        studioSession: {
          step: 4,
          searchMode: "radius",
          radiusKm: 1.5,
          soldAgeDays: 90,
          expand: false,
          ring: [],
        },
      },
      selectedComps: { version: 1, items: [...sold, active] },
      analysis: soldCount === 2 ? {
        version: 1,
        soldCompCount: sold.length,
        activeCompCount: 1,
        conditionalCompCount: 0,
        medianSoldPrice: sold.length ? 1_005_000 : null,
        medianPricePerSqft: sold.length ? 468 : null,
        observedSoldLow: sold.length ? 960_000 : null,
        observedSoldHigh: sold.length ? 1_050_000 : null,
        actualMedianSoldPrice: sold.length ? 1_005_000 : null,
        adjustedMedianPrice: sold.length ? 1_007_500 : null,
        adjustedObservedLow: sold.length ? 950_000 : null,
        adjustedObservedHigh: sold.length ? 1_065_000 : null,
        weightedIndicatedLow: sold.length ? 967_200 : null,
        weightedIndicatedMid: sold.length ? 1_007_500 : null,
        weightedIndicatedHigh: sold.length ? 1_047_800 : null,
        confidence: sold.length >= 3 ? "GOOD" : sold.length > 0 ? "LIMITED" : "LIMITED",
        confidenceReasons: ["Synthetic sold evidence"],
        widenStage: 1,
        marketContext:
          "1 active listing provides competition context (not sold evidence).",
        limitedInventory: sold.length < 3,
      } : null,
    },
    brand,
    agent: {
      name: "Jordan Hale",
      email: "jordan.hale@example.test",
      phone: "416-555-0148",
      designation: "Sales Representative",
      photoUrl: theme.portrait ? (demo?.portrait ?? portraitDataUrl()) : null,
    },
    brokerageName: "Synthetic Brokerage",
    preparedForName: "Sample Client",
    subjectPhotoUrls:
      options?.photos ??
      (demo
        ? [demo.exterior, demo.living, demo.kitchen, demo.primary, demo.dining]
        : undefined),
    photoNotice: demo ? DEMO_PHOTO_NOTICE : null,
  });
}
