/**
 * Lead Intelligence Phase 1 scoring selftest.
 * Run: node --import tsx scripts/lead-intelligence-selftest.ts
 */
import assert from "node:assert/strict";
import {
  EMPTY_INTELLIGENCE_SIGNALS,
  canUseCustomerScopedSignals,
  isScannerEmailOpen,
  scoreLeadIntelligence,
} from "../src/lib/agent/lead-intelligence";
import { hotnessFromSignals } from "../src/lib/agent/hotness";

const now = new Date("2027-01-01T12:00:00.000Z");

function baseLead(overrides: Partial<Parameters<typeof scoreLeadIntelligence>[0]> = {}) {
  return {
    status: "CONTACTED",
    score: 8,
    createdAt: new Date("2026-12-01T12:00:00.000Z"),
    firstRespondedAt: new Date("2026-12-02T12:00:00.000Z"),
    source: "WEBSITE_SIGNUP",
    inquiryTag: null,
    intent: "BUYER",
    isBuyer: true,
    isSeller: false,
    hasConsumerAccount: true,
    ...overrides,
  };
}

function testNormalizedRange() {
  const hot = scoreLeadIntelligence(
    baseLead({ source: "SHOWING_REQUEST", status: "NEW_LEAD", firstRespondedAt: null }),
    {
      ...EMPTY_INTELLIGENCE_SIGNALS,
      views7d: 40,
      distinctListings7d: 12,
      saves: 8,
      searches: 4,
      inquiryCount: 3,
      inboundCount: 4,
      lastInboundAt: now,
      unansweredInbound: true,
      viewingRequest: true,
      emailClicks: 5,
      emailOpens: 9,
      lastSeenAt: now,
    },
    now,
  );
  assert.ok(hot.engagement >= 0 && hot.engagement <= 100);
  assert.equal(hot.classification, "HOT");
}

function testInquiryBeatsPassiveBrowsing() {
  const inquiry = scoreLeadIntelligence(
    baseLead({ source: "PROPERTY_INQUIRY" }),
    { ...EMPTY_INTELLIGENCE_SIGNALS, inquiryCount: 1 },
    now,
  );
  const browsing = scoreLeadIntelligence(
    baseLead(),
    {
      ...EMPTY_INTELLIGENCE_SIGNALS,
      views7d: 6,
      distinctListings7d: 3,
      lastSeenAt: now,
    },
    now,
  );
  assert.ok(inquiry.engagement > browsing.engagement);
}

function testEmailOpensAreWeakAndScannerIgnored() {
  assert.equal(
    isScannerEmailOpen({
      sentAt: now,
      openedAt: new Date(now.getTime() + 5_000),
    }),
    true,
  );
  const opens = scoreLeadIntelligence(
    baseLead(),
    { ...EMPTY_INTELLIGENCE_SIGNALS, emailOpens: 12 },
    now,
  );
  const clicks = scoreLeadIntelligence(
    baseLead(),
    { ...EMPTY_INTELLIGENCE_SIGNALS, emailClicks: 2 },
    now,
  );
  assert.ok(opens.engagement < clicks.engagement);
  assert.ok(opens.engagement <= 20);
}

function testDuplicateViewsDoNotInflatePastCap() {
  const modest = scoreLeadIntelligence(
    baseLead(),
    { ...EMPTY_INTELLIGENCE_SIGNALS, views7d: 5, distinctListings7d: 5 },
    now,
  );
  const flooded = scoreLeadIntelligence(
    baseLead(),
    { ...EMPTY_INTELLIGENCE_SIGNALS, views7d: 400, distinctListings7d: 5 },
    now,
  );
  assert.ok(flooded.engagement - modest.engagement <= 6);
}

function testInsufficientVsCold() {
  const insufficient = scoreLeadIntelligence(
    baseLead({
      hasConsumerAccount: false,
      status: "CONTACTED",
      source: "MANUAL",
      score: 0,
    }),
    EMPTY_INTELLIGENCE_SIGNALS,
    now,
  );
  const cold = scoreLeadIntelligence(
    baseLead({ score: 0 }),
    {
      ...EMPTY_INTELLIGENCE_SIGNALS,
      views7d: 1,
      distinctListings7d: 1,
      lastSeenAt: new Date("2026-11-01T12:00:00.000Z"),
      lastMeaningfulAt: new Date("2026-11-01T12:00:00.000Z"),
    },
    now,
  );
  assert.equal(insufficient.classification, "INSUFFICIENT");
  assert.equal(cold.classification, "COLD");
}

function testReactivatedSeparateFromClass() {
  const result = scoreLeadIntelligence(
    baseLead(),
    {
      ...EMPTY_INTELLIGENCE_SIGNALS,
      views7d: 4,
      distinctListings7d: 3,
      lastMeaningfulAt: new Date("2026-12-30T12:00:00.000Z"),
      previousMeaningfulAt: new Date("2026-12-01T12:00:00.000Z"),
    },
    now,
  );
  assert.equal(result.reactivated, true);
  assert.notEqual(result.classification, "INSUFFICIENT");
}

function testFollowUpUrgencySeparateFromEngagement() {
  const quietHot = scoreLeadIntelligence(
    baseLead({ source: "SHOWING_REQUEST" }),
    {
      ...EMPTY_INTELLIGENCE_SIGNALS,
      inquiryCount: 1,
      viewingRequest: true,
      saves: 3,
    },
    now,
  );
  const urgent = scoreLeadIntelligence(
    baseLead({ status: "NEW_LEAD", firstRespondedAt: null, source: "SHOWING_REQUEST" }),
    {
      ...EMPTY_INTELLIGENCE_SIGNALS,
      unansweredInbound: true,
      lastInboundAt: now,
      viewingRequest: true,
    },
    now,
  );
  assert.ok(urgent.followUpUrgency > quietHot.followUpUrgency);
}

function testSellerSignals() {
  const seller = scoreLeadIntelligence(
    baseLead({
      intent: "SELLER",
      isBuyer: false,
      isSeller: true,
      source: "HOME_VALUATION",
    }),
    { ...EMPTY_INTELLIGENCE_SIGNALS, sellerValuation: true, monitors: 2 },
    now,
  );
  assert.equal(seller.side, "SELLER");
  assert.ok(seller.reasons.some((reason) => reason.key === "valuation"));
}

function testManualLeadWithoutAccount() {
  const result = scoreLeadIntelligence(
    baseLead({
      hasConsumerAccount: false,
      source: "PROPERTY_INQUIRY",
      status: "NEW_LEAD",
      firstRespondedAt: null,
    }),
    EMPTY_INTELLIGENCE_SIGNALS,
    now,
  );
  assert.ok(result.engagement > 0);
  assert.ok(result.recommendedActions.length > 0);
}

function testPassiveSignalsDecayOverTime() {
  const recent = scoreLeadIntelligence(
    baseLead(),
    {
      ...EMPTY_INTELLIGENCE_SIGNALS,
      views7d: 8,
      distinctListings7d: 4,
      lastSeenAt: now,
      lastMeaningfulAt: now,
    },
    now,
  );
  const stale = scoreLeadIntelligence(
    baseLead(),
    {
      ...EMPTY_INTELLIGENCE_SIGNALS,
      views7d: 8,
      distinctListings7d: 4,
      lastSeenAt: new Date("2026-12-10T12:00:00.000Z"),
      lastMeaningfulAt: new Date("2026-12-10T12:00:00.000Z"),
    },
    now,
  );
  assert.ok(recent.engagement > stale.engagement);
}

function testHotnessFromSignalsStaysBounded() {
  const hot = hotnessFromSignals(
    {
      leadId: "lead-a",
      customerId: "cust-a",
      status: "NEW_LEAD",
      score: 10,
      createdAt: now,
      firstRespondedAt: null,
    },
    { views24h: 10, distinctListings24h: 3, lastSeenAt: now },
    now,
  );
  assert.ok(hot.hotness >= 0 && hot.hotness <= 100);
  assert.equal(hot.isOnline, true);
  assert.equal(hot.binge, true);
}

function testTenantHelper() {
  assert.equal(
    canUseCustomerScopedSignals({
      leadWorkspaceId: "ws-1",
      customerWorkspaceId: "ws-1",
    }),
    true,
  );
  assert.equal(
    canUseCustomerScopedSignals({
      leadWorkspaceId: "ws-1",
      customerWorkspaceId: "ws-2",
    }),
    false,
  );
  assert.equal(
    canUseCustomerScopedSignals({
      leadWorkspaceId: "ws-1",
      customerWorkspaceId: null,
    }),
    false,
  );
}

testNormalizedRange();
testInquiryBeatsPassiveBrowsing();
testEmailOpensAreWeakAndScannerIgnored();
testDuplicateViewsDoNotInflatePastCap();
testInsufficientVsCold();
testReactivatedSeparateFromClass();
testFollowUpUrgencySeparateFromEngagement();
testSellerSignals();
testManualLeadWithoutAccount();
testPassiveSignalsDecayOverTime();
testHotnessFromSignalsStaysBounded();
testTenantHelper();
console.log("lead-intelligence-selftest: ok");
