/**
 * Lead Intelligence Phase 3 matching and intent selftest.
 * Run: node --import tsx scripts/lead-intelligence-phase3-selftest.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  EMPTY_INTELLIGENCE_SIGNALS,
  scoreLeadIntelligence,
} from "../src/lib/agent/lead-intelligence";
import {
  suppressDuplicateOpportunities,
  type LeadOpportunity,
} from "../src/lib/agent/lead-opportunities";
import {
  mergeBuyerMatchPreferences,
  rankPropertyMatches,
  scorePropertyMatch,
} from "../src/lib/agent/property-matching";
import {
  EMPTY_PURCHASE_INTENT_SIGNALS,
  scorePurchaseIntent,
} from "../src/lib/agent/purchase-intent";
import { INTELLIGENT_AUTOMATION_DEFAULTS } from "../src/lib/intelligent-automation/policy";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

const inferred = {
  cities: ["Kitchener"],
  communities: [],
  propertyTypes: ["DETACHED"],
  minBeds: 3,
  maxBeds: null,
  minPrice: null,
  maxPrice: 900000,
  transactionType: "SALE" as const,
  searchCount: 4,
  listingViewCount: 6,
  sampleMls: ["X1"],
};

function listing(overrides: Record<string, unknown> = {}) {
  return {
    mlsNumber: "X100",
    status: "ACTIVE",
    transactionType: "SALE",
    propertyType: "DETACHED",
    listPrice: 799000,
    beds: 3,
    baths: 2,
    parkingSpaces: 2,
    city: "Kitchener",
    community: "Downtown",
    ...overrides,
  };
}

function testConfirmedOverridesInferred() {
  const prefs = mergeBuyerMatchPreferences({
    confirmed: {
      cities: ["Waterloo"],
      communities: [],
      propertyTypes: ["CONDO_APT"],
      minPrice: 400000,
      maxPrice: 650000,
      minBeds: 2,
      transactionType: "SALE",
    },
    inferred,
  });
  assert.deepEqual(prefs.cities.value, ["Waterloo"]);
  assert.equal(prefs.cities.origin, "confirmed");
  assert.equal(prefs.maxPrice.value, 650000);
  assert.equal(prefs.propertyTypes.value[0], "CONDO_APT");
}

function testBudgetAndHardRequirements() {
  const prefs = mergeBuyerMatchPreferences({
    confirmed: {
      cities: ["Kitchener"],
      communities: [],
      propertyTypes: ["DETACHED"],
      minPrice: 500000,
      maxPrice: 800000,
      minBeds: 3,
      transactionType: "SALE",
    },
    inferred: null,
  });
  const overBudget = scorePropertyMatch({
    listing: listing({ listPrice: 910000 }),
    prefs,
  });
  assert.equal(overBudget.hardFailed, true);
  assert.equal(overBudget.eligible, false);

  const wrongCity = scorePropertyMatch({
    listing: listing({ city: "Cambridge" }),
    prefs,
  });
  assert.equal(wrongCity.hardFailed, true);

  const good = scorePropertyMatch({
    listing: listing(),
    prefs,
  });
  assert.equal(good.hardFailed, false);
  assert.equal(good.eligible, true);
  assert.ok(good.score >= 70);
  assert.ok(good.reasons.length > 0);
}

function testDoesNotInventMissingAttributes() {
  const prefs = mergeBuyerMatchPreferences({
    confirmed: {
      cities: ["Kitchener"],
      communities: [],
      propertyTypes: [],
      minPrice: null,
      maxPrice: null,
      minBeds: 3,
      transactionType: null,
    },
    inferred: null,
  });
  const missingBeds = scorePropertyMatch({
    listing: listing({ beds: null }),
    prefs,
  });
  assert.equal(
    missingBeds.reasons.some((reason) => reason.key === "beds"),
    false,
  );
  assert.equal(
    missingBeds.mismatches.some((reason) => reason.key === "beds"),
    false,
  );
}

function testIntentAndInsufficientData() {
  const empty = scorePurchaseIntent(EMPTY_PURCHASE_INTENT_SIGNALS);
  assert.equal(empty.classification, "INSUFFICIENT");
  assert.equal(empty.score, null);

  const staff = scorePurchaseIntent({
    ...EMPTY_PURCHASE_INTENT_SIGNALS,
    viewingRequest: true,
    technicalStaff: true,
  });
  assert.equal(staff.classification, "INSUFFICIENT");
  assert.equal(staff.score, null);

  const high = scorePurchaseIntent({
    ...EMPTY_PURCHASE_INTENT_SIGNALS,
    viewingRequest: true,
    confirmedPreferences: true,
    purchaseTimeframe: "NOW",
    mortgageFinancing: "PRE_APPROVED",
    savedListings: 3,
    repeatViews: 2,
    recentActivity: true,
  });
  assert.equal(high.classification, "HIGH");
  assert.equal(high.confirmed, true);
  assert.ok((high.score ?? 0) >= 60);
  assert.ok(high.reasons.some((reason) => reason.origin === "confirmed"));
}

function testDuplicateOpportunitySuppression() {
  const row = (id: string): LeadOpportunity => ({
    id,
    kind: "REPEAT_INTEREST",
    leadId: "lead-1",
    leadName: "Ada",
    mlsNumber: "X100",
    propertyLabel: "1 King",
    reason: "Repeat views",
    recencyAt: "2027-01-02T00:00:00.000Z",
    recommendedAction: "Follow up",
    matchScore: null,
    intentScore: 70,
  });
  const unique = suppressDuplicateOpportunities([row("a"), row("b")]);
  assert.equal(unique.length, 1);
}

function testPhase1Compatibility() {
  const result = scoreLeadIntelligence(
    {
      status: "NEW_LEAD",
      score: 4,
      createdAt: new Date("2026-12-20T12:00:00.000Z"),
      firstRespondedAt: null,
      source: "WEBSITE_SIGNUP",
      inquiryTag: null,
      intent: "BUYER",
      isBuyer: true,
      isSeller: false,
      hasConsumerAccount: true,
    },
    EMPTY_INTELLIGENCE_SIGNALS,
    new Date("2027-01-02T12:00:00.000Z"),
  );
  assert.ok(result.engagement >= 0);
  assert.ok(result.followUpUrgency >= 0);
}

function testIsolationEntitlementAndNoCompetingEngines() {
  const loader = read("src/lib/agent/load-lead-property-matching.ts");
  assert.match(loader, /canUseCustomerScopedSignals/);
  assert.match(loader, /userIsTechnicalStaff/);
  assert.match(loader, /buildPrismaEntitledInventoryWhere/);
  assert.match(loader, /loadBuyerIntent/);
  assert.match(loader, /PROPERTY_MATCH_CANDIDATE_TAKE/);
  assert.doesNotMatch(loader, /openai|anthropic|gemini/i);

  const launchpad = read("src/lib/agent/load-launchpad-opportunities.ts");
  assert.match(launchpad, /technicalStaff/);
  assert.match(launchpad, /suppressDuplicateOpportunities/);
  assert.match(launchpad, /dataSource: "mls"/);

  const engine = read("src/lib/intelligent-automation/engine.ts");
  assert.match(engine, /computeHotnessMap/);
  assert.match(engine, /loadWorkspaceMatchingOpportunities/);
  assert.doesNotMatch(engine, /sendMarketingEmail/);
  assert.doesNotMatch(engine, /sendMarketingSms/);

  const payload = read("src/lib/agent/launchpad-payload.ts");
  assert.match(payload, /opportunities/);
  assert.match(payload, /intelligence/);

  const phase3 = INTELLIGENT_AUTOMATION_DEFAULTS.filter((rule) =>
    [
      "new_high_match",
      "price_reduction_interest",
      "high_intent_reactivation",
      "property_specific_follow_up",
    ].includes(rule.key),
  );
  assert.equal(phase3.length, 4);
}

function testRankingKeepsEligibleOnly() {
  const prefs = mergeBuyerMatchPreferences({
    confirmed: {
      cities: ["Kitchener"],
      communities: [],
      propertyTypes: [],
      minPrice: null,
      maxPrice: 800000,
      minBeds: null,
      transactionType: "SALE",
    },
    inferred: null,
  });
  const ranked = rankPropertyMatches([
    scorePropertyMatch({ listing: listing({ mlsNumber: "A", listPrice: 700000 }), prefs }),
    scorePropertyMatch({ listing: listing({ mlsNumber: "B", listPrice: 950000 }), prefs }),
  ]);
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0]?.mlsNumber, "A");
}

function main() {
  testConfirmedOverridesInferred();
  testBudgetAndHardRequirements();
  testDoesNotInventMissingAttributes();
  testIntentAndInsufficientData();
  testDuplicateOpportunitySuppression();
  testPhase1Compatibility();
  testIsolationEntitlementAndNoCompetingEngines();
  testRankingKeepsEligibleOnly();
  console.log("lead-intelligence-phase3-selftest: ok");
}

main();
