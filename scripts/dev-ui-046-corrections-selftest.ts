/**
 * Save Search enablement, inquiry-count sharing, and sold-price display contracts.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findMatchingSavedSearch, savedSearchPayloadFromCallback } from "../src/lib/auth/save-search-intent";
import { CUSTOMER_INQUIRY_SOURCES } from "../src/lib/agent/inquiry-sources";
import { buildSavedSearchQuery } from "../src/lib/listings/search-state/query";
import type { CommittedSearch } from "../src/lib/listings/search-state/types";

function read(path: string): string {
  return readFileSync(path, "utf8");
}

const cambridge = savedSearchPayloadFromCallback(
  "/search?transactionType=SALE&city=Cambridge&minBeds=4&propertyTypes=DETACHED",
);
assert.ok(cambridge);
assert.equal(cambridge.query.transactionType, "SALE");
assert.equal(cambridge.query.city, "Cambridge");
assert.equal(cambridge.query.minBeds, "4");
assert.equal(cambridge.query.propertyTypes, "DETACHED");
assert.equal("view" in cambridge.query, false);

const same = findMatchingSavedSearch(
  [{ id: "a", query: cambridge.query }],
  { ...cambridge.query },
);
assert.equal(same?.id, "a");
const changed = findMatchingSavedSearch(
  [{ id: "a", query: cambridge.query }],
  { ...cambridge.query, minBeds: "5" },
);
assert.equal(changed, null);

const button = read("src/components/account/SaveSearchButton.tsx");
assert.equal(button.includes("sessionBaselineKey"), false);
assert.equal(button.includes("No new search criteria to save"), false);
assert.match(button, /findMatchingSavedSearch/);
assert.match(button, /openGuestSaveSearchIntent/);
assert.match(button, /label = "Save Search"/);
assert.match(button, /Saved Search/);

const save = read("src/lib/listings/save-primary-search.ts");
assert.match(save, /emailAlerts: input\.emailAlerts === true/);
const route = read("src/app/api/saved-searches/route.ts");
assert.match(route, /emailAlerts: parsed\.data\.emailAlerts === true/);
assert.match(route, /engagementType: "SAVE_SEARCH"/);

const committed = {
  segment: "RESIDENTIAL",
  transactionType: "SALE",
  dataSource: "",
  cities: ["Cambridge"],
  community: "",
  communities: ["Hespeler", "Preston"],
  q: "detached",
  minPrice: "",
  maxPrice: "",
  minBeds: "4",
  minBaths: "",
  propertyTypes: ["DETACHED"],
  openHouseOnly: false,
  statuses: ["ACTIVE"],
  sort: "newest",
  view: "map",
  mapArea: { west: 1, south: 2, east: 3, north: 4 },
} as CommittedSearch;
const stored = buildSavedSearchQuery(committed);
assert.deepEqual(stored.communities, ["Hespeler", "Preston"]);
assert.equal("view" in stored, false);
assert.equal("mapArea" in stored, false);
assert.equal(stored.q, undefined);

assert.deepEqual(
  [...CUSTOMER_INQUIRY_SOURCES],
  ["PROPERTY_INQUIRY", "SHOWING_REQUEST", "VIRTUAL_VIEWING", "HOME_VALUATION"],
);
for (const file of [
  "src/lib/agent/leads-dashboard.ts",
  "src/lib/agent/lead-profile-v2/load-rail.ts",
  "src/lib/mobile/v2/load-lead-engagement.ts",
]) {
  assert.match(read(file), /CUSTOMER_INQUIRY_SOURCES/);
}

const detail = read("apps/pro-mobile/src/screens/LeadDetailScreen.tsx");
assert.equal(detail.includes("listedEngagement"), false);
assert.match(detail, /toProfileSummary/);
assert.match(detail, /Inq: engagementProfile\.inquiries/);
const engagement = read("src/lib/mobile/v2/load-lead-engagement.ts");
assert.match(engagement, /inquiries: inquiryCount/);
assert.match(engagement, /soldPrice: enriched\.soldPrice/);

const modal = read("apps/pro-mobile/src/components/PropertyDetailModal.tsx");
assert.match(modal, /ListingPriceLines/);
assert.equal(modal.includes("formatListingPrice"), false);

console.log("dev-ui-046-corrections-ok");
