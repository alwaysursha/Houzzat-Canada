/**
 * Desktop CMA report appearance, typography, and comparison layout.
 * Does not touch the database.
 */

import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MLS_DISCLAIMER_TEXT } from "../src/lib/compliance/mls-disclaimer-text";
import { renderCmaPrintHtml } from "../src/lib/cma/print-html";
import {
  CMA_MARKET_DISCLAIMER,
  type CmaPresentationComp,
  type CmaPresentationDto,
} from "../src/lib/cma/presentation";
import {
  readAgentReportColor,
  resolveReportColor,
  retainAgentReportColor,
  writeAgentReportColor,
} from "../src/lib/cma/report-appearance";
import {
  clientSearchExplanation,
  displayAddress,
  distanceAwayLabel,
  lotMeasurementLabel,
  shownDistanceKm,
} from "../src/lib/cma/report-copy";
import { formatCad } from "../src/lib/cma/money";
import {
  soldEvidencePrice,
  valuateSoldComparables,
  type SoldValuation,
} from "../src/lib/cma/valuation";
import { formatPrice } from "../src/lib/listings/constants";
import { mergeStaffCategoryPrefs } from "../src/lib/notifications/staff-categories";

assert.equal(
  displayAddress({
    addressLine: "79 Grand Flats Trail, Kitchener",
    city: "Kitchener",
  }),
  "79 Grand Flats Trail, Kitchener",
);
assert.equal(lotMeasurementLabel("0.25", null), "Not recorded");
assert.equal(lotMeasurementLabel("0.25", "acres"), "0.25 acres");
assert.equal(lotMeasurementLabel("4500", "Square Feet"), "4500 sq ft");
assert.equal(lotMeasurementLabel(null, "acres"), "Not recorded");
assert.equal(shownDistanceKm(1.26), 1.3);
assert.equal(distanceAwayLabel(1.26), "1.3 km away");
assert.equal(distanceAwayLabel(shownDistanceKm(1.26)), distanceAwayLabel(1.26));
assert.match(MLS_DISCLAIMER_TEXT, /MLS®/);
assert.match(MLS_DISCLAIMER_TEXT, /Canadian Real Estate Association \(CREA\)/);
assert.match(MLS_DISCLAIMER_TEXT, /PropTx/);
assert.match(MLS_DISCLAIMER_TEXT, /Virtual Office Website \(VOW\)/);
assert.equal(formatPrice(694000), formatCad(694000));
assert.match(formatCad(694000), /\$694,000/);

const technical =
  "Requested 8 sold comparables. The first search found 2 sold comparables, short of 8. The permitted expansion stages ran through 6 km and 180 days and found 8. Expansion stopped because the requested count was reached. Subject category remained DETACHED. The property category was not changed between stages.";
const plain = clientSearchExplanation(technical);
assert.match(plain, /found 8/);
assert.match(plain, /6 km/);
assert.match(plain, /180 days/);
assert.match(plain, /widened/);
assert.match(plain, /Property type stayed DETACHED/);
assert.doesNotMatch(plain, /permitted expansion stages/);
assert.doesNotMatch(plain, /property category was not changed/);

const prefs = writeAgentReportColor({ new_lead: false, staffEmail: { tasks: false } }, "#1B4332");
assert.equal(readAgentReportColor(prefs), "#1b4332");
assert.equal((prefs as { new_lead?: boolean }).new_lead, false);
const merged = mergeStaffCategoryPrefs(prefs, {
  category: "tasks",
  channel: "email",
  enabled: true,
});
assert.equal(readAgentReportColor(merged), "#1b4332");
assert.equal(merged.staffEmail && (merged.staffEmail as { tasks?: boolean }).tasks, true);

assert.equal(
  resolveReportColor({
    snapshotColor: "#6B2D3C",
    agentDefault: "#1B4332",
    workspaceColor: "#2563EB",
    delivered: true,
  }),
  "#6b2d3c",
);
assert.equal(
  resolveReportColor({
    snapshotColor: null,
    agentDefault: "#1B4332",
    workspaceColor: "#2563EB",
    delivered: true,
  }),
  "#2563eb",
);
assert.equal(
  resolveReportColor({
    snapshotColor: null,
    agentDefault: "#1B4332",
    workspaceColor: "#2563EB",
    delivered: false,
  }),
  "#1b4332",
);

function comp(
  index: number,
  role: CmaPresentationComp["role"],
  photoUrl: string | null,
): CmaPresentationComp {
  const sold = role === "SOLD";
  const soldPrice = sold ? 690000 + index * 4000 : null;
  const sqft = 1800 + index * 20;
  const distanceKm = shownDistanceKm(0.4 + index / 10);
  const adjustmentAmount = sold ? 5000 : null;
  const adjustmentReason = sold ? "Smaller lot" : null;
  const adjustedPrice = soldEvidencePrice({
    role,
    score: 90 - index,
    outlier: false,
    property: { soldPrice, sqft },
    adjustmentAmount,
    adjustmentReason,
  });
  return {
    mlsNumber: `CMA-${index}`,
    role,
    source: "AUTO",
    score: 90 - index,
    distanceKm,
    reasons: ["Same property type"],
    negativeReasons: [],
    outlier: false,
    outlierReason: null,
    photoUrl,
    addressLine: `${100 + index} Example Street, Kitchener`,
    unitNumber: null,
    city: "Kitchener",
    community: "Forest Heights",
    beds: 3,
    baths: 2,
    sqft,
    lotSizeArea: index % 2 === 0 ? "0.18" : "40 x 120",
    lotSizeUnits: index % 2 === 0 ? "acres" : null,
    garageType: "Attached",
    parkingSpaces: 2,
    maintenanceFee: null,
    listPrice: 730000 + index * 5000,
    soldPrice,
    soldAt: sold ? "2026-06-01T00:00:00.000Z" : null,
    daysOnMarket: 12,
    pricePerSqft:
      soldPrice != null && sqft > 0 ? Math.round(soldPrice / sqft) : null,
    matchExplanation: `Same property type · ${distanceAwayLabel(distanceKm)}`,
    adjustmentAmount,
    adjustmentReason,
    adjustedPrice,
    brokerageName: "North Shore Realty",
  };
}

function dto(input: {
  sold: number;
  active: number;
  conditional?: number;
  color: string;
  photo: boolean;
  agent: string;
  logoUrl?: string | null;
  portraitUrl?: string | null;
  subjectPhotoUrl?: string | null;
  compPhotoUrl?: string | null;
}): { document: CmaPresentationDto; valuation: SoldValuation } {
  const compPhoto = input.photo ? (input.compPhotoUrl ?? null) : null;
  const sold = Array.from({ length: input.sold }, (_, index) =>
    comp(index + 1, "SOLD", compPhoto),
  );
  const active = Array.from({ length: input.active }, (_, index) =>
    comp(100 + index, "ACTIVE", compPhoto),
  );
  const conditional = Array.from({ length: input.conditional ?? 0 }, (_, index) =>
    comp(200 + index, "CONDITIONAL", compPhoto),
  );
  const valuation = valuateSoldComparables(
    sold.map((item) => ({
      role: item.role,
      score: item.score,
      outlier: item.outlier,
      property: { soldPrice: item.soldPrice, sqft: item.sqft },
      adjustmentAmount: item.adjustmentAmount,
      adjustmentReason: item.adjustmentReason,
    })),
  );
  const document: CmaPresentationDto = {
    reportId: "appearance",
    preparedAt: "December 16, 2026",
    preparedForName: "Jordan Lee",
    subject: {
      addressLine: "79 Grand Flats Trail, Kitchener",
      unitNumber: null,
      city: "Kitchener",
      community: "Forest Heights",
      postalCode: "N2E 0A1",
      propertyType: "DETACHED",
      photoUrl: input.photo ? (input.subjectPhotoUrl ?? null) : null,
      photos: [],
      fields: [
        { label: "Beds", value: "4" },
        { label: "Baths", value: "3" },
        { label: "Lot", value: "0.21 acres" },
      ],
      beds: 4,
      baths: 3,
      sqft: 2400,
      listPrice: 899000,
    },
    searchCriteria: `The search was widened through 6 km and 180 days and found ${valuation.soldCount} sold homes. The property type stayed the same.`,
    analysis: {
      soldCompCount: valuation.soldCount,
      activeCompCount: active.length,
      conditionalCompCount: conditional.length,
      medianSoldPrice: valuation.actualMedian,
      actualLow: valuation.actualLow,
      actualHigh: valuation.actualHigh,
      adjustedMedian: valuation.adjustedMedian,
      adjustedLow: valuation.adjustedLow,
      adjustedHigh: valuation.adjustedHigh,
      medianPricePerSqft: valuation.medianPricePerSqft,
      observedSoldLow: valuation.actualLow,
      observedSoldHigh: valuation.actualHigh,
      indicatedLow: valuation.indicatedLow,
      indicatedMid: valuation.indicatedMid,
      indicatedHigh: valuation.indicatedHigh,
      confidence: valuation.quality,
      confidenceReasons: [valuation.note],
      marketContext: "Current listings are competition context, not sold evidence.",
      limitedInventory: valuation.quality === "LIMITED" || valuation.quality === "INSUFFICIENT",
      searchWidened: true,
    },
    soldComps: sold,
    competitionComps: [...active, ...conditional],
    comparisonRows: [
      { label: "Beds", subject: "4", comps: sold.map((item) => String(item.beds)) },
      { label: "Bathrooms", subject: "3", comps: sold.map((item) => String(item.baths)) },
      {
        label: "Living Area (sqft)",
        subject: "2,400",
        comps: sold.map((item) => (item.sqft ?? 0).toLocaleString("en-CA")),
      },
      {
        label: "Lot",
        subject: "0.21 acres",
        comps: sold.map((item) => lotMeasurementLabel(item.lotSizeArea, item.lotSizeUnits)),
      },
      { label: "Sold price", subject: "—", comps: sold.map((item) => formatCad(item.soldPrice)) },
      {
        label: "Adjustment",
        subject: "—",
        comps: sold.map((item) => formatCad(item.adjustmentAmount)),
      },
      {
        label: "Adjusted price",
        subject: "—",
        comps: sold.map((item) => formatCad(item.adjustedPrice)),
      },
    ],
    recommendation: {
      listPrice: valuation.indicatedMid,
      note: valuation.note,
      narrative: "The recommended price is the system-supported indicated midpoint of the adjusted sold comparables.",
      summary: "Comparative market analysis",
    },
    brand: {
      displayName: input.agent === "Avery" ? "HouzzatPRO" : "Canary Homes",
      logoUrl: input.logoUrl ?? null,
      brokerageName: input.agent === "Avery" ? "North Shore Brokerage" : "Canary Brokerage",
      brokerageLogoUrl: null,
      website: null,
      primaryColor: input.color,
      secondaryColor: "#1c1917",
      accentColor: input.color,
    },
    agent: {
      name: input.agent === "Avery" ? "Avery Lang" : "Morgan Ellis",
      designation: "Sales Representative",
      email: input.agent === "Avery" ? "avery@example.invalid" : "morgan@example.invalid",
      phone: "519-555-0148",
      photoUrl: input.portraitUrl ?? null,
      website: null,
    },
    disclaimer: CMA_MARKET_DISCLAIMER,
    mlsDisclaimer: MLS_DISCLAIMER_TEXT,
    platformCredit: "Powered by HouzzatPRO",
    photoNotice: input.photo ? null : "No photograph was on file for the subject.",
    testDocument: true,
  };
  return { document, valuation };
}

const tenReport = dto({
  sold: 10,
  active: 4,
  conditional: 2,
  color: "#6B2D3C",
  photo: false,
  agent: "Morgan",
});
const ten = renderCmaPrintHtml(tenReport.document);
const pairReport = dto({
  sold: 2,
  active: 0,
  color: "#1B4332",
  photo: false,
  agent: "Avery",
});
const pair = renderCmaPrintHtml(pairReport.document);
assert.equal(pairReport.valuation.actualMedian, 696000);
assert.equal(pairReport.valuation.actualLow, 694000);
assert.equal(pairReport.valuation.actualHigh, 698000);
assert.equal(pairReport.valuation.adjustedMedian, 701000);
assert.match(pair, /<dt>Actual median sold<\/dt><dd>\$696,000<\/dd>/);
assert.match(pair, /<dt>Adjusted median<\/dt><dd>\$701,000<\/dd>/);
assert.match(pair, /\$694,000/);
assert.match(pair, /\$698,000/);
assert.doesNotMatch(pair, /\$710,000/);
assert.match(pair, /margin:\s*0\.5in/);
assert.doesNotMatch(pair, /break-before:\s*page/);
assert.doesNotMatch(pair, /min-height:\s*9\.2in/);
assert.doesNotMatch(pair, /class="cover-photo"/);
assert.doesNotMatch(pair, /class="portrait"/);
assert.doesNotMatch(pair, /<div class="comp-media">/);
assert.match(pair, /Photo unavailable/);
assert.match(pair, /<th>Bathrooms<\/th>/);
assert.match(pair, /<th>Living Area \(sqft\)<\/th>/);
assert.match(pair, /<th>Beds<\/th>/);
assert.match(pair, /<th>Lot<\/th>/);
assert.match(pair, /<th>Sold price<\/th>/);
assert.match(pair, /<th>Adjustment<\/th>/);
assert.match(pair, /<th>Adjusted price<\/th>/);
assert.match(pair, /Same property type · 0\.5 km away/);
assert.match(pair, /Same property type · 0\.6 km away/);
assert.doesNotMatch(pair, /0\.8 km away/);
assert.match(pair, />0\.5 km</);
assert.match(pair, />0\.6 km</);
assert.match(pair, /Canadian Real Estate Association \(CREA\)/);
assert.match(pair, /PropTx/);
assert.match(pair, /Virtual Office Website \(VOW\)/);
assert.doesNotMatch(pair, /Listing data is used with authorization/);
assert.match(
  ten,
  /<div class="lead-in">\s*<h2>Current market competition<\/h2>[\s\S]*?<article class="card/,
);
assert.equal(ten.split('<section class="comparison">').length - 1, 3);
assert.match(ten, /Sold homes 1–4 of 10/);
assert.match(ten, /\$694,000/);
assert.match(ten, /\$699,000/);
assert.match(ten, /Sold homes 9–10 of 10/);
assert.match(ten, /101 Example Street, Kitchener/);
assert.doesNotMatch(ten, /Kitchener, Kitchener/);
assert.match(ten, /0\.18 acres/);
assert.match(ten, /Not recorded/);
assert.match(ten, /font-family:"Manrope"/);
assert.match(ten, /font-family:"Inter"/);
assert.match(ten, /data:font\/woff2;base64/);
assert.doesNotMatch(ten, /Georgia/);
assert.doesNotMatch(ten, /Times New Roman/);
assert.doesNotMatch(ten, /fonts\.googleapis/);
assert.doesNotMatch(ten, /font-weight:\s*700/);
assert.match(ten, /Avery|Morgan Ellis/);
assert.match(ten, /Sales Representative/);
assert.match(ten, /Canary Brokerage/);
assert.match(ten, /Listing brokerage North Shore Realty/);
assert.match(ten, /class="sheet"/);
assert.match(ten, /Active listings/);
assert.match(ten, /Conditional listings/);

function pngDataUri(
  width: number,
  height: number,
  paint: (x: number, y: number) => [number, number, number],
): string {
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y += 1) {
    const row = y * (1 + width * 3);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = paint(x, y);
      const offset = row + 1 + x * 3;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
    }
  }
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    let crc = 0xffffffff;
    for (const byte of body) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) {
        crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
      }
    }
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([length, body, checksum]);
  };
  const png = Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

function housePhoto(sky: string, door: string): string {
  const channels = (hex: string): [number, number, number] => [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
  const skyRgb = channels(sky);
  const doorRgb = channels(door);
  return pngDataUri(640, 400, (x, y) => {
    if (y >= 292) return [118, 150, 92];
    if (y >= 96 && y <= 188) {
      const halfWidth = 16 + (y - 96) * 1.65;
      if (Math.abs(x - 320) <= halfWidth) return [92, 74, 62];
    }
    if (x >= 214 && x <= 426 && y >= 176 && y <= 300) {
      if ((x >= 246 && x <= 300 && y >= 206 && y <= 252) || (x >= 340 && x <= 394 && y >= 206 && y <= 252)) {
        return [186, 210, 220];
      }
      if (x >= 300 && x <= 342 && y >= 228 && y <= 300) return doorRgb;
      return [236, 230, 220];
    }
    return skyRgb;
  });
}

function photoFile(name: string): string | null {
  const roots = [
    join(process.cwd(), "public/media/royal-collection/high-octane/itso-demo-1001", name),
    join(process.cwd(), "../../public/media/royal-collection/high-octane/itso-demo-1001", name),
  ];
  for (const path of roots) {
    try {
      return `data:image/webp;base64,${readFileSync(path).toString("base64")}`;
    } catch {
      // Try the next checkout. The synthetic drawing remains the fallback.
    }
  }
  return null;
}

function portraitPhoto(): string {
  return pngDataUri(240, 240, (x, y) => {
    const dx = x - 120;
    const dy = y - 96;
    if (dx * dx + dy * dy < 58 * 58) return [214, 176, 148];
    if (y < 78 && dx * dx + (y - 78) * (y - 78) < 62 * 62) return [74, 52, 40];
    if (y > 168) return [27, 67, 50];
    return [244, 241, 236];
  });
}

const house = housePhoto("#8ec6ea", "#1B4332");
const altHouse = housePhoto("#d7e6f2", "#6B2D3C");
const logo =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="72"><rect width="320" height="72" fill="#ffffff"/><rect x="4" y="8" width="56" height="56" rx="8" fill="#1B4332"/><text x="76" y="46" font-family="Manrope, sans-serif" font-size="28" fill="#1c1917">HouzzatPRO</text></svg>`,
  );
const portrait = portraitPhoto();
const branded = renderCmaPrintHtml(
  dto({
    sold: 4,
    active: 2,
    conditional: 1,
    color: "#1B4332",
    photo: true,
    agent: "Avery",
    logoUrl: logo,
    portraitUrl: portrait,
    subjectPhotoUrl: house,
    compPhotoUrl: altHouse,
  }).document,
);
assert.match(branded, /class="cover-photo"/);
assert.match(branded, /class="portrait"/);
assert.match(branded, /class="logo"/);
assert.match(branded, /class="comp-photo"/);
assert.match(branded, /HouzzatPRO/);
assert.match(branded, /North Shore Brokerage/);
assert.match(branded, /#1b4332/i);
assert.doesNotMatch(branded, /fill='%231c1917'/);
assert.doesNotMatch(branded, /fill='%23d6d3d1'/);

const out = process.env.CMA_REPORT_OUT;
if (out) {
  mkdirSync(out, { recursive: true });
  const files: Array<[string, CmaPresentationDto]> = [
    ["cma-2-sold", pairReport.document],
    [
      "cma-5-sold",
      dto({ sold: 5, active: 0, color: "#1B4332", photo: false, agent: "Avery" }).document,
    ],
    ["cma-10-sold-6-competing", tenReport.document],
    [
      "cma-no-photo",
      dto({ sold: 3, active: 1, color: "#0B1F3A", photo: false, agent: "Avery" }).document,
    ],
    [
      "cma-branded",
      dto({
        sold: 4,
        active: 2,
        conditional: 1,
        color: "#1B4332",
        photo: true,
        agent: "Avery",
        logoUrl: logo,
        portraitUrl: portrait,
        subjectPhotoUrl: photoFile("01-exterior.webp") ?? house,
        compPhotoUrl: photoFile("02-living-room.webp") ?? altHouse,
      }).document,
    ],
  ];
  for (const [name, document] of files) {
    writeFileSync(join(out, `${name}.html`), renderCmaPrintHtml(document));
  }
}

console.log("cma report appearance checks passed");
