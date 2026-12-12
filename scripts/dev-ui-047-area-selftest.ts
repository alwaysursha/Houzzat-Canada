import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  browseStatusesForSearch,
  searchStatusCompatibleWithTransaction,
} from "../src/lib/listings/browse-status";

assert.deepEqual(
  browseStatusesForSearch({ status: "SOLD", transactionType: "SALE" }),
  ["SOLD"],
);
assert.deepEqual(
  browseStatusesForSearch({ status: "LEASED", transactionType: "LEASE" }),
  ["LEASED"],
);
assert.deepEqual(
  browseStatusesForSearch({
    status: "SOLD_CONDITIONAL",
    transactionType: "SALE",
  }),
  ["SOLD_CONDITIONAL"],
);
assert.deepEqual(
  browseStatusesForSearch({ status: "ACTIVE", transactionType: "LEASE" }),
  ["ACTIVE"],
);
assert.ok(
  browseStatusesForSearch({ status: "ACTIVE", transactionType: "SALE" }).includes(
    "ACTIVE",
  ),
);
assert.equal(
  searchStatusCompatibleWithTransaction("SALE", "LEASED"),
  false,
);
assert.equal(
  searchStatusCompatibleWithTransaction("LEASE", "SOLD"),
  false,
);
assert.equal(
  searchStatusCompatibleWithTransaction("SALE", "SOLD"),
  true,
);
assert.equal(
  searchStatusCompatibleWithTransaction("LEASE", "LEASED"),
  true,
);

const feed = readFileSync("apps/pro-mobile/src/lib/property-response.ts", "utf8");
assert.match(feed, /mode: "feed"/);
assert.equal(feed.includes('listingStatus === "ACTIVE" ? "feed"'), false);

const route = readFileSync(
  "src/app/api/mobile/v2/properties/search/route.ts",
  "utf8",
);
assert.match(route, /browseStatusesForSearch/);
assert.match(route, /canonicalServiceArea/);

const homepage = readFileSync(
  "src/components/home/PersonalizeHomepageModal.tsx",
  "utf8",
);
assert.equal(homepage.includes("emailAlerts: true"), false);

const gate = readFileSync("src/lib/communications/send-enforcement.ts", "utf8");
assert.match(gate, /reason: "lookup_failed"/);
assert.match(gate, /blocked: true,\s*reason: "workspace_unknown"/);

const planner = readFileSync(
  "apps/pro-mobile/src/screens/ViewingsPlannerScreen.tsx",
  "utf8",
);
assert.equal(planner.includes("mailto:"), false);
assert.equal(planner.includes("sms:"), false);
assert.match(planner, /ViewingPlanShareSheet/);

const sheet = readFileSync(
  "apps/pro-mobile/src/components/ListingMessageSheet.tsx",
  "utf8",
);
assert.equal(sheet.includes("<ActivityIndicator color=\"#0F766E\" style="), false);

const tag = readFileSync(
  "apps/pro-mobile/src/components/VerificationTag.tsx",
  "utf8",
);
assert.equal(tag.includes("useColorScheme"), false);
assert.match(tag, /Appearance.getColorScheme/);

console.log("dev-ui-047 area and suppression checks ok");
