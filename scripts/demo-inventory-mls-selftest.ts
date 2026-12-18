/**
 * Isolated checks for demonstration inventory and MLS connection policy.
 * No database, no provider network, and no production workspace writes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEMO_LISTING_CATALOG } from "@/lib/listings/demo/catalog";
import { demoListingDetail } from "@/lib/listings/demo/detail";
import { verifyDemoPreviewHandoff, signDemoPreviewHandoff } from "@/lib/listings/demo/preview-handoff";
import {
  DEMO_WEBSITE_NOTICE,
  demoInventoryAllowed,
  isMissingInventorySchemaSignal,
  isSyntheticDemoListing,
  usesExistingMlsEntitlement,
} from "@/lib/listings/demo/policy";
import { autocompleteDemoListings, demoHomeRails, relatedDemoListings, searchDemoListings } from "@/lib/listings/demo/query";
import { MLS_PROVIDER_CATALOG, isImplementedMlsProvider } from "@/lib/listings/mls-providers/catalog";
import { testPropTxConnection } from "@/lib/listings/mls-providers/proptx-test";
import {
  connectionAuditMetadata,
  evaluateLiveConnectionActivation,
  listingDataAuthorized,
  platformCredentialReplacementAllowed,
  providerAuthenticationSucceeded,
} from "@/lib/platform/data-connections/activation";
import { assertActiveMasterAdminOperator } from "@/lib/platform/auth/require-platform-operator";
import { ownerTemplatePreviewCookieOptions } from "@/lib/tenancy/owner-template-preview";
import {
  decryptConnectionCredentials,
  encryptConnectionCredentials,
  encryptionKeyFromSecret,
  redactConnectionCredentials,
} from "@/lib/tenancy/data-connection/secrets";

const bruce = "cmxqykqo9004d08jvm7h61jbx";
const other = "cm-other-workspace";
const signatureCities = [
  "Mississauga",
  "Brampton",
  "Milton",
  "Oakville",
  "Burlington",
  "Kitchener",
  "Cambridge",
];

const counts = {
  activeResidential: DEMO_LISTING_CATALOG.filter(
    (row) => row.status === "ACTIVE" && row.segment === "RESIDENTIAL" && row.transactionType === "SALE",
  ).length,
  sold: DEMO_LISTING_CATALOG.filter((row) => row.status === "SOLD").length,
  soldConditional: DEMO_LISTING_CATALOG.filter((row) => row.status === "SOLD_CONDITIONAL").length,
  lease: DEMO_LISTING_CATALOG.filter(
    (row) => row.status === "ACTIVE" && row.segment === "RESIDENTIAL" && row.transactionType === "LEASE",
  ).length,
  commercial: DEMO_LISTING_CATALOG.filter((row) => row.segment === "COMMERCIAL").length,
};
assert.deepEqual(counts, {
  activeResidential: 40,
  sold: 25,
  soldConditional: 10,
  lease: 20,
  commercial: 5,
});
assert.equal(DEMO_LISTING_CATALOG.length, 100);
assert.ok(new Set(DEMO_LISTING_CATALOG.map((row) => row.imageUrls[0])).size >= 8);
assert.ok(DEMO_LISTING_CATALOG.filter((row) => row.openHouses.length > 0).length >= 15);
for (const row of DEMO_LISTING_CATALOG) {
  assert.ok(row.mlsNumber.startsWith("DEMO-"));
  assert.equal(row.isMock, true);
  assert.equal(row.dataSource, "demo");
  assert.match(row.description, /not a real property/i);
  assert.equal(new Set(row.imageUrls).size, row.imageUrls.length);
  assert.ok(row.imageUrls.every((url) => url.startsWith("/demo-listings/")));
  assert.equal(row.imageUrls.some((url) => url.includes("lifestyle")), false);
  assert.equal(row.province, "ON");
  for (const openHouse of row.openHouses) {
    assert.ok(new Date(openHouse.startsAt).getTime() > Date.parse("2026-12-17T00:00:00.000Z"));
  }
}

assert.equal(demoInventoryAllowed({ mode: "DEMO", workspaceId: bruce }), true);
assert.equal(demoInventoryAllowed({ mode: "DEMO", workspaceId: other }), true);
assert.equal(demoInventoryAllowed({ mode: "DEMO", workspaceId: "" }), false);
assert.equal(demoInventoryAllowed({ mode: "NONE", workspaceId: bruce }), false);
assert.equal(demoInventoryAllowed({ mode: "LIVE_MLS", workspaceId: bruce }), false);
assert.equal(usesExistingMlsEntitlement({ mode: "NONE", workspaceId: bruce }), true);
assert.equal(usesExistingMlsEntitlement({ mode: "LIVE_MLS", workspaceId: bruce }), true);
assert.equal(usesExistingMlsEntitlement({ mode: "DEMO", workspaceId: bruce }), false);
assert.equal(usesExistingMlsEntitlement({ mode: "DEMO", workspaceId: "" }), true);
assert.equal(isMissingInventorySchemaSignal("P2021", ""), true);
assert.equal(isMissingInventorySchemaSignal("P2022", ""), true);
assert.equal(isMissingInventorySchemaSignal(null, "connect ECONNREFUSED"), false);
assert.equal(
  isMissingInventorySchemaSignal(null, 'relation "WorkspaceListingInventorySetting" does not exist'),
  true,
);
assert.equal(platformCredentialReplacementAllowed("platform-env:proptx", true), false);
assert.equal(platformCredentialReplacementAllowed("platform-env:proptx", false), true);
assert.equal(providerAuthenticationSucceeded({ authenticatedAt: new Date(), errorCode: null }), true);
assert.equal(
  listingDataAuthorized({
    providerImplemented: true,
    status: "PENDING",
    credentialPresent: true,
    providerAuthenticated: true,
    errorCode: null,
    capabilityCount: 1,
    membershipStatus: "VERIFIED",
  }),
  false,
);
const previewCookie = ownerTemplatePreviewCookieOptions();
assert.equal(previewCookie.path, "/");
assert.equal(previewCookie.sameSite, "lax");
assert.equal(previewCookie.httpOnly, true);
const handoff = signDemoPreviewHandoff({
  workspaceId: bruce,
  secret: "preview-test-secret",
  nowMs: Date.parse("2026-12-17T12:00:00.000Z"),
  ttlSec: 120,
});
assert.deepEqual(
  verifyDemoPreviewHandoff(handoff, "preview-test-secret", Date.parse("2026-12-17T12:01:00.000Z")),
  { workspaceId: bruce },
);
assert.equal(
  verifyDemoPreviewHandoff(handoff, "preview-test-secret", Date.parse("2026-12-17T12:03:00.000Z")),
  null,
);
assert.equal(verifyDemoPreviewHandoff(handoff, "other-secret", Date.parse("2026-12-17T12:01:00.000Z")), null);

const rails = demoHomeRails({ cities: signatureCities, limit: 12 });
assert.ok(rails.newListings.length > 0);
assert.ok(rails.openHouses.length > 0);
assert.ok(rails.sold.length > 0);
assert.ok(rails.forLease.length > 0);
assert.ok(rails.commercial.length > 0);
for (const card of [...rails.newListings, ...rails.sold, ...rails.forLease]) {
  assert.ok(card.mlsNumber.startsWith("DEMO-"));
}

const detail = demoListingDetail(DEMO_LISTING_CATALOG[0]!);
assert.ok(detail.media.length >= 5);
assert.equal(detail.media[0]?.isPrimary, true);
assert.ok(detail.listPrice > 0);
assert.ok(Number.isFinite(detail.lat) && Number.isFinite(detail.lng));
assert.ok(detail.history.length > 0);
const sold = DEMO_LISTING_CATALOG.find((row) => row.status === "SOLD" && (row.soldPrice ?? 0) > 0);
if (!sold || sold.soldPrice == null) throw new Error("sold demonstration listing is missing a price");
assert.equal(demoListingDetail(sold).soldPrice, sold.soldPrice);
const related = relatedDemoListings({
  mlsNumber: sold.mlsNumber,
  mode: "same-area",
  tab: "sold",
  limit: 8,
});
assert.ok(related.length > 0);
assert.ok(related.every((card) => card.mlsNumber.startsWith("DEMO-") && card.city === sold.city));
assert.equal(related.some((card) => card.mlsNumber === sold.mlsNumber), false);

const filtered = searchDemoListings({
  city: "Mississauga",
  status: "ACTIVE",
  minBeds: 2,
  minPrice: 1000,
  maxPrice: 5000000,
  openHouseOnly: true,
  west: -90,
  south: 40,
  east: -70,
  north: 50,
});
assert.ok(filtered.total > 0);
assert.equal(searchDemoListings({ dataSource: "mls", status: "SOLD" }).total, 0);
assert.ok(searchDemoListings({ q: "N1R 1A1", status: "ALL", transactionType: "ALL" }).total > 0);
const demoHints = autocompleteDemoListings("DEMO-007");
assert.equal(demoHints[0]?.mlsNumber, "DEMO-007");
assert.ok(autocompleteDemoListings("Garden").some((row) => row.mlsNumber === "DEMO-007"));
assert.ok(autocompleteDemoListings("Cambridge").some((row) => row.type === "city" || row.city === "Cambridge"));

const liveSearch = readFileSync("src/lib/typesense/search.ts", "utf8");
const liveAutocomplete = readFileSync("src/lib/typesense/autocomplete.ts", "utf8");
const provider = readFileSync("src/lib/listings/provider.ts", "utf8");
assert.equal(liveSearch.includes("listings/demo"), false);
assert.equal(liveAutocomplete.includes("listings/demo"), false);
assert.equal(provider.includes("listings/demo"), false);
const entitlement = readFileSync("src/lib/tenancy/listing-entitlement/resolve.ts", "utf8");
const proptxConfig = readFileSync("src/lib/proptx/config.ts", "utf8");
const proptxSync = readFileSync("src/lib/proptx/sync.ts", "utf8");
assert.equal(entitlement.includes("WorkspaceListingInventorySetting"), false);
assert.equal(entitlement.includes("WORKSPACE_CONNECTION_SECRET_KEY"), false);
assert.equal(proptxConfig.includes("WORKSPACE_CONNECTION_SECRET_KEY"), false);
assert.equal(proptxSync.includes("listings/demo"), false);
const access = readFileSync("src/lib/listings/demo/access.ts", "utf8");
assert.equal(access.includes("OWNER_TEMPLATE_PREVIEW_COOKIE"), false);
assert.equal(DEMO_WEBSITE_NOTICE, "Demo Website — Sample Listings");
const layout = readFileSync("src/app/(marketing)/layout.tsx", "utf8");
assert.ok(layout.includes("DEMO_WEBSITE_NOTICE"));
const robots = readFileSync("src/app/robots.ts", "utf8");
assert.ok(robots.includes("demoInventoryAllowed"));
const relatedRoute = readFileSync("src/app/api/listings/related/route.ts", "utf8");
assert.ok(relatedRoute.includes("relatedDemoListings"));
const gallery = readFileSync("src/app/api/listings/[mlsNumber]/gallery/route.ts", "utf8");
assert.ok(gallery.includes("demoListingForServerPreview"));
const insights = readFileSync("src/app/api/listings/[mlsNumber]/insights/route.ts", "utf8");
assert.ok(insights.indexOf("isSyntheticDemoListing") < insights.indexOf("getMarketPulse("));
const leads = readFileSync("src/app/api/leads/route.ts", "utf8");
assert.ok(leads.indexOf("startsWith(DEMO_MLS_PREFIX)") < leads.indexOf("publicResolveOrCreateLead("));
const inventoryPanel = readFileSync("src/components/platform/PlatformListingInventory.tsx", "utf8");
assert.equal(inventoryPanel.includes("Open Demo Website"), false);
const onboarding = readFileSync("src/lib/platform/onboarding/manual-tenant.ts", "utf8");
assert.ok(onboarding.includes("listingInventorySetting?.mode === \"DEMO\""));
const detailPage = readFileSync("src/app/(marketing)/listing/[...parts]/listing-operational.tsx", "utf8");
assert.ok(detailPage.indexOf("developmentFixture || sampleListing") < detailPage.indexOf("listingView.create"));
const panel = readFileSync("src/app/api/listings/[mlsNumber]/panel/route.ts", "utf8");
assert.ok(panel.indexOf("isSyntheticDemoListing") < panel.indexOf("listingView.create"));
assert.equal(proptxSync.includes("WORKSPACE_CONNECTION_SECRET_KEY"), false);
assert.ok(provider.includes("__entitlement_deny__"));
const migration = readFileSync(
  "prisma/migrations/20261217130000_demo_inventory_and_connection_secrets/migration.sql",
  "utf8",
);
assert.match(migration, /NOT APPLIED/);

const key = encryptionKeyFromSecret("selftest-key");
const ciphertext = encryptConnectionCredentials(
  { endpointUrl: "https://example.test", tokenId: "token", bearerToken: "secret-value" },
  key,
);
assert.equal(ciphertext.includes("secret-value"), false);
const restored = decryptConnectionCredentials(ciphertext, key);
assert.equal(restored.bearerToken, "secret-value");
assert.throws(() => decryptConnectionCredentials(ciphertext, encryptionKeyFromSecret("different-key")));
const redacted = redactConnectionCredentials(restored);
assert.equal(redacted.bearerToken, "[redacted]");
const audit = connectionAuditMetadata({
  workspaceId: bruce,
  organizationId: "org",
  providerKey: "proptx",
  implemented: true,
  credentialPresent: true,
  capabilities: ["ACTIVE_LISTINGS"],
});
assert.equal(JSON.stringify(audit).includes("secret-value"), false);
assert.equal("bearerToken" in audit, false);

assert.deepEqual(
  MLS_PROVIDER_CATALOG.filter((provider) => provider.implemented).map((provider) => provider.key),
  ["proptx"],
);
assert.equal(isImplementedMlsProvider("crea-ddf"), false);

async function main() {
const rejected = await testPropTxConnection(
  { endpointUrl: "https://example.test", tokenId: "token", bearerToken: "nope" },
  async () => new Response("no", { status: 401 }),
);
assert.equal(rejected.ok, false);
if (rejected.ok) throw new Error("invalid credentials were accepted");
const activation = evaluateLiveConnectionActivation({
  providerImplemented: true,
  credentialPresent: true,
  verified: false,
  errorCode: rejected.code,
  capabilityCount: 1,
  membershipStatus: "VERIFIED",
});
assert.equal(activation.ok, false);
const unimplemented = evaluateLiveConnectionActivation({
  providerImplemented: false,
  credentialPresent: true,
  verified: true,
  errorCode: null,
  capabilityCount: 1,
  membershipStatus: "VERIFIED",
});
assert.equal(unimplemented.ok, false);
if (!unimplemented.ok) assert.equal(unimplemented.code, "PROVIDER_NOT_IMPLEMENTED");

assert.throws(
  () => assertActiveMasterAdminOperator(null, "operator@example.com"),
  /Platform operator access required/,
);
assert.throws(
  () =>
    assertActiveMasterAdminOperator(
      { id: "op", userId: "user", role: "MASTER_ADMIN", status: "DISABLED" },
      "operator@example.com",
    ),
  /disabled/i,
);
assert.throws(
  () =>
    assertActiveMasterAdminOperator(
      { id: "op", userId: "user", role: "SALES", status: "ACTIVE" },
      "operator@example.com",
    ),
  /role not enabled/i,
);
const master = assertActiveMasterAdminOperator(
  { id: "op", userId: "user", role: "MASTER_ADMIN", status: "ACTIVE" },
  "operator@example.com",
);
assert.equal(master.role, "MASTER_ADMIN");

assert.equal(isSyntheticDemoListing({ mlsNumber: "DEMO-001", dataSource: "demo" }), true);
assert.equal(isSyntheticDemoListing({ mlsNumber: "demo-014" }), true);
assert.equal(isSyntheticDemoListing({ mlsNumber: "C12417469", dataSource: "mls" }), false);
assert.equal(isSyntheticDemoListing({ mlsNumber: "FSBO-TOR01", dataSource: "fsbo" }), false);
const soldRail = readFileSync(new URL("../src/components/home/HomeSoldRail.tsx", import.meta.url), "utf8");
const accessGate = readFileSync(new URL("../src/components/listings/ListingAccessGate.tsx", import.meta.url), "utf8");
assert.match(soldRail, /isSyntheticDemoListing\(listing\)/);
assert.match(soldRail, /LockedSoldCard/);
assert.match(accessGate, /isSyntheticDemoListing\(\{ mlsNumber \}\)/);
assert.match(accessGate, /!syntheticDemo/);

console.log("demo inventory and MLS connection selftest passed");
}

void main();
