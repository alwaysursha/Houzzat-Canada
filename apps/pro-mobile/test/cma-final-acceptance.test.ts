/**
 * Final CMA acceptance checks that do not need a database or a renderer service.
 * Branding, adjustments, recorded zeros, MLS photo URLs, and the production
 * mobile API decision.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listingPhotoSrc } from "../../../src/lib/listings/photo-src.ts";
import { cmaReportAgentIdentity } from "../../../src/lib/cma/report-identity.ts";
import { recordedArea, recordedCount } from "../../../src/lib/cma/recorded-fact.ts";
import { buildSamplePresentation } from "../../../src/lib/cma/sample-report.ts";
import { renderCmaPrintHtml } from "../../../src/lib/cma/print-html.ts";
import {
  soldEvidencePrice,
  valuateSoldComparables,
} from "../../../src/lib/cma/valuation.ts";
import { workspaceBrandingRowToBrand } from "../../../src/lib/tenancy/resolve-workspace-brand.ts";
import { TENANT_B_TEST_BRANDING_ROW } from "../../../src/lib/tenancy/test-fixtures/tenant-b-brand.ts";
import { cmaStudioApiBase } from "../src/lib/cma-studio-api.ts";
import { applyNativeVariant } from "../src/lib/variant-flags.ts";
import type { CmaSelectedComp } from "../../../src/lib/cma/schema.ts";

const REPO = join(__dirname, "../../..");

function sold(
  price: number,
  adjustmentAmount?: number,
  adjustmentReason?: string,
): CmaSelectedComp {
  return {
    mlsNumber: adjustmentAmount == null ? "BASE" : "ADJ",
    source: "AUTO",
    role: "SOLD",
    score: 80,
    reasons: [],
    negativeReasons: [],
    outlier: false,
    distanceKm: 0.4,
    adjustmentAmount,
    adjustmentReason,
    property: {
      addressLine: "21 Eden Test Trail",
      unitNumber: null,
      city: "Kitchener",
      community: null,
      postalCode: null,
      propertyType: "TOWNHOUSE",
      beds: 3,
      baths: 0,
      sqft: 0,
      livingAreaRange: null,
      parkingSpaces: 0,
      yearBuilt: null,
      maintenanceFee: null,
      listPrice: 700000,
      soldPrice: price,
      soldAt: "2026-11-01T00:00:00.000Z",
      listedAt: "2026-10-01T00:00:00.000Z",
      daysOnMarket: 0,
      status: "SOLD",
      lat: 43.45,
      lng: -80.49,
      brokerageName: "Test Listing Brokerage",
    },
  };
}

applyNativeVariant({
  devFlavor: false,
  perfLogs: false,
  appName: "HouzzatPRO",
  stagingWebOrigin: "",
});

const production = cmaStudioApiBase("https://app.houzzatpro.com");
assert.equal(production.ok, true);
if (production.ok) {
  assert.equal(production.base, "https://app.houzzatpro.com/api/mobile/v2");
}

const canary = workspaceBrandingRowToBrand(
  TENANT_B_TEST_BRANDING_ROW.workspaceId,
  TENANT_B_TEST_BRANDING_ROW,
);
const northRow = {
  ...TENANT_B_TEST_BRANDING_ROW,
  workspaceId: "tenant_north_test",
  displayName: "North Shore Realty",
  logoUrl: "https://cdn.example.test/north-logo.png",
  brokerageLogoUrl: "https://cdn.example.test/north-brokerage.png",
  primaryColor: "#0f6b4c",
};
const north = workspaceBrandingRowToBrand(northRow.workspaceId, northRow);
assert.equal(canary.displayName, "Tenant Canary");
assert.equal(north.displayName, "North Shore Realty");
assert.equal(canary.displayName.includes("Houzzat"), false);
assert.equal(north.displayName.includes("Houzzat"), false);
assert.notEqual(canary.colors.primary, north.colors.primary);

const avery = cmaReportAgentIdentity({
  workspaceId: "ws-avery",
  userId: "user-avery",
  name: "Avery Lang",
  email: "avery.lang@example.test",
  userPhone: "519-555-0148",
  userImage: "https://cdn.example.test/avery.jpg",
  profilePhone: null,
  profileDesignation: "Sales Representative",
  membership: {
    workspaceId: "ws-avery",
    userId: "user-avery",
    status: "ACTIVE",
  },
  professionalDesignation: null,
  professionalCellPhone: null,
  brokerageRegisteredName: "Lang Realty Ltd.",
  brokerageAffiliation: "Ignored Affiliation",
});
assert.equal(avery.photoUrl, "https://cdn.example.test/avery.jpg");
assert.equal(avery.phone, "519-555-0148");
assert.equal(avery.email, "avery.lang@example.test");
assert.equal(avery.designation, "Sales Representative");
assert.equal(avery.brokerageName, "Lang Realty Ltd.");

const inactive = cmaReportAgentIdentity({
  ...{
    workspaceId: "ws-avery",
    userId: "user-avery",
    name: "Avery Lang",
    email: "avery.lang@example.test",
    userPhone: null,
    userImage: "https://cdn.example.test/avery.jpg",
    profilePhone: null,
    profileDesignation: null,
    professionalDesignation: null,
    professionalCellPhone: null,
    brokerageRegisteredName: null,
    brokerageAffiliation: null,
  },
  membership: {
    workspaceId: "ws-avery",
    userId: "user-avery",
    status: "INVITED",
  },
});
assert.equal(inactive.photoUrl, null);

const other = cmaReportAgentIdentity({
  workspaceId: "ws-north",
  userId: "user-north",
  name: "Morgan Ellis",
  email: "morgan.ellis@example.test",
  userPhone: null,
  userImage: "https://cdn.example.test/morgan.jpg",
  profilePhone: "416-555-0199",
  profileDesignation: "Broker",
  membership: {
    workspaceId: "ws-north",
    userId: "user-north",
    status: "ACTIVE",
  },
  professionalDesignation: null,
  professionalCellPhone: null,
  brokerageRegisteredName: "North Shore Brokerage",
  brokerageAffiliation: null,
});
assert.equal(other.name, "Morgan Ellis");
assert.equal(other.brokerageName, "North Shore Brokerage");
assert.notEqual(other.photoUrl, avery.photoUrl);

const base = valuateSoldComparables([sold(680000), sold(680000)]);
const moved = valuateSoldComparables([
  sold(680000, 45000, "Renovated kitchen"),
  sold(680000, -20000, "Smaller lot"),
]);
assert.equal(soldEvidencePrice(sold(680000, 45000, "Renovated kitchen")), 725000);
assert.equal(soldEvidencePrice(sold(680000, -20000, "Smaller lot")), 660000);
assert.equal(base.indicatedLow, 652800);
assert.equal(base.indicatedHigh, 707200);
assert.notEqual(moved.indicatedMid, base.indicatedMid);
assert.ok((moved.adjustedMedian ?? 0) !== (base.adjustedMedian ?? 0));

assert.equal(recordedCount(0, "bd"), "0 bd");
assert.equal(recordedCount(null, "bd"), "Not recorded");
assert.equal(recordedArea(0), "0 sf");
assert.equal(recordedArea(null), "Size not recorded");

const direct = listingPhotoSrc(
  "https://dvvjkgh94f2v6.cloudfront.net/listing/photo.jpg",
);
assert.equal(direct, "https://dvvjkgh94f2v6.cloudfront.net/listing/photo.jpg");
const proxied = listingPhotoSrc("https://media.example-mls.test/photo.jpg");
assert.equal(
  proxied,
  "/api/listings/photo?src=https%3A%2F%2Fmedia.example-mls.test%2Fphoto.jpg",
);
assert.equal(listingPhotoSrc("/media/royal-collection/high-octane/itso-demo-1001/01-exterior.webp"), "/media/royal-collection/high-octane/itso-demo-1001/01-exterior.webp");

const dto = buildSamplePresentation("emerald");
dto.brand.displayName = north.displayName;
dto.brand.logoUrl = north.logoUrl;
dto.brand.brokerageName = other.brokerageName;
dto.brand.brokerageLogoUrl = north.brokerageLogoUrl;
dto.agent = {
  name: other.name ?? "Agent",
  designation: other.designation,
  email: other.email,
  phone: other.phone,
  photoUrl: other.photoUrl,
  website: null,
};
dto.testDocument = true;
if (dto.soldComps[0]) dto.soldComps[0].brokerageName = "Test Listing Brokerage";
const html = renderCmaPrintHtml(dto);
assert.match(html, /North Shore Realty/);
assert.match(html, /North Shore Brokerage/);
assert.match(html, /morgan\.jpg/);
assert.match(html, /416-555-0199/);
assert.match(html, /Test document/);
assert.match(html, /Listing brokerage Test Listing Brokerage/);
assert.equal(html.includes("always six pages"), false);

const studio = readFileSync(
  join(REPO, "src/app/api/agent/cma/studio/route.ts"),
  "utf8",
);
assert.match(studio, /leadId: z\.string\(\)\.trim\(\)\.min\(1\)\.max\(128\)\.nullable\(\)\.optional\(\)/);
const web = readFileSync(join(REPO, "src/components/agent/CmaStudioClient.tsx"), "utf8");
assert.match(web, /suggestAddress\(event\.target\.value, \{ autoResolve: true \}\)/);
assert.match(web, /void suggestAddress\(event\.target\.value\)/);
assert.equal(web.includes('label className="text-sm">Latitude'), false);
assert.match(web, /draftId && !discovery\?\.photos\.length/);
assert.match(web, /Do not type latitude or longitude/);
const api = readFileSync(join(REPO, "apps/pro-mobile/src/lib/cma-studio-api.ts"), "utf8");
const productionBranch = api.slice(api.indexOf("if (!isDevFlavor())"), api.indexOf("const raw = origin.trim()"));
assert.match(productionBranch, /PRODUCTION_MOBILE_API_BASE/);
assert.equal(productionBranch.includes("feature branch"), false);
assert.match(web, /Comps/);
assert.match(web, /Download \/ Print PDF/);
assert.match(web, /A lead is not required/);
assert.match(web, /Full screen/);
const mobile = readFileSync(
  join(REPO, "apps/pro-mobile/src/screens/CmaStudioScreen.tsx"),
  "utf8",
);
assert.match(mobile, /creationMode === "auto" && step >= 2/);
assert.match(mobile, /Coordinates are not typed in/);
assert.equal(mobile.includes('Field label="Latitude"'), false);
assert.match(mobile, /No MLS photograph is on file/);
assert.equal(mobile.includes('(creationMode === "manual" || step >= 3) && step === 2'), false);
const pdf = readFileSync(join(REPO, "src/lib/cma/pdf.ts"), "utf8");
assert.match(pdf, /scope: "workspace"/);
const publicPage = readFileSync(
  join(REPO, "src/app/(marketing)/cma/[token]/page.tsx"),
  "utf8",
);
assert.match(publicPage, /decidePublicCmaAccess/);

console.log("cma final acceptance checks passed");
