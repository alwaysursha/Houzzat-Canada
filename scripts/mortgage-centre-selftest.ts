import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { affordability, closingCosts, estimate, loan, minimumDown, payment, schedule } from "../src/lib/mortgage/mortgage-engine.ts";
import { isStale, parseRates } from "../src/lib/mortgage/boc-rates.ts";
import {
  mergeRateQuotes,
  parseFallbackMetadata,
  parseRateSnapshot,
  shouldRefreshRates,
  singleFlight,
  toPublicMortgageRates,
  validFallbackRate,
  type RateSnapshot,
} from "../src/lib/mortgage/rate-policy.ts";
import { mortgageCentreHref, readMortgageQuery } from "../src/lib/mortgage/mortgage-query.ts";
import type { RateQuote } from "../src/lib/mortgage/boc-rates.ts";

const near = (actual: number, expected: number, tolerance = 0.01) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);

const sample = { price: 800000, down: 160000, rate: 4.5, years: 25, tax: 450, insurance: 150, utilities: 300 };
near(estimate(sample).monthly, 3542.23);
near(estimate(sample).total, 4442.23);
near(payment(300000, 0, 25), 1000);
assert.equal(minimumDown(500000), 25000);
assert.equal(minimumDown(800000), 55000);
assert.equal(minimumDown(1500000), 300000);
assert.throws(() => loan(800000, 54999));
near(loan(800000, 80000).premium, 22320);
near(loan(800000, 120000).premium, 19040);
assert.equal(loan(800000, 160000).premium, 0);
assert.throws(() => loan(800000, 80000, 30));
assert.match(
  (() => {
    try {
      loan(800000, 80000, 30);
      return "";
    } catch (error) {
      return error instanceof Error ? error.message : "";
    }
  })(),
  /not prohibited/,
);
assert.throws(() => estimate({ ...sample, rate: NaN }));
assert.throws(() => estimate({ ...sample, price: Number.POSITIVE_INFINITY }));
assert.throws(() => payment(100000, 4, 0));
assert.throws(() => payment(100000, 31, 25));

const amortization = schedule(sample);
near(amortization.rows.at(-1)?.balance ?? -1, 0);
near(amortization.rows.reduce((sum, row) => sum + row.principal, 0), 640000);
assert.ok(schedule({ ...sample, extra: 200 }).months < amortization.months);
const repaid = amortization.rows.reduce((sum, row) => sum + row.principal, 0);
near(repaid + amortization.interestTotal, estimate(sample).monthly * amortization.months, 1);

const housing = affordability({ ...sample, income: 150000, debt: 500, heat: 100 });
assert.equal(housing.qualifiedRate, 6.5);
assert.ok(housing.tds > housing.gds);
assert.equal(affordability({ ...sample, rate: 2, income: 150000, debt: 0, heat: 0 }).qualifiedRate, 5.25);

const closing = closingCosts({
  ...sample,
  toronto: true,
  eligibleFirstTime: true,
  legal: 2000,
  inspection: 500,
  other: 500,
});
near(closing.ontario, 12475);
near(closing.municipal, 12475);
near(closing.rebate, 8475);
near(closing.cashRequired, 179475);
assert.equal(closingCosts({ ...sample, toronto: false, eligibleFirstTime: false, legal: 0, inspection: 0, other: 0 }).rebate, 0);
assert.throws(() =>
  closingCosts({
    ...sample,
    price: 2500000,
    down: 500000,
    toronto: true,
    eligibleFirstTime: false,
    legal: 0,
    inspection: 0,
    other: 0,
  }),
);

const quotes = parseRates(
  {
    observations: [
      { d: "2026-12-09", V80691335: { v: "6.19" } },
      { d: "2026-12-16", V80691335: { v: "6.20" }, V80691333: { v: "bad" } },
      { d: "2027-01-01", V80691335: { v: "9" } },
    ],
  },
  "2026-12-18T00:00:00Z",
);
assert.equal(quotes.length, 1);
assert.equal(quotes[0]?.rate, 6.2);
assert.equal(isStale(quotes[0]!, Date.parse("2026-12-18")), false);
assert.equal(isStale(quotes[0]!, Date.parse("2027-01-01")), true);
assert.throws(() => parseRates({ nope: true }));

const older: RateQuote = {
  term: "fiveYear",
  rate: 6.1,
  observedOn: "2026-12-09",
  checkedAt: "2026-12-09T00:00:00Z",
  source: "Bank of Canada",
  kind: "posted benchmark",
};
const newer: RateQuote = { ...older, rate: 6.2, observedOn: "2026-12-16", checkedAt: "2026-12-16T00:00:00Z" };
const oneYear: RateQuote = { ...older, term: "oneYear", rate: 5.4, observedOn: "2026-12-16" };
const merged = mergeRateQuotes([newer, oneYear], [older]);
assert.equal(merged.find((quote) => quote.term === "fiveYear")?.rate, 6.2);
assert.equal(merged.find((quote) => quote.term === "oneYear")?.rate, 5.4);
const partial = mergeRateQuotes(merged, [{ ...oneYear, rate: 5.5, observedOn: "2026-12-23", checkedAt: "2026-12-23T00:00:00Z" }]);
assert.equal(partial.find((quote) => quote.term === "fiveYear")?.rate, 6.2);
assert.equal(partial.find((quote) => quote.term === "oneYear")?.rate, 5.5);

const fresh: RateSnapshot = {
  quotes: [newer],
  checkedAt: "2026-12-18T12:00:00Z",
  attemptedAt: "2026-12-18T12:00:00Z",
  feed: "ok",
};
assert.equal(shouldRefreshRates(fresh, Date.parse("2026-12-18T12:30:00Z")), false);
assert.equal(shouldRefreshRates(fresh, Date.parse("2026-12-18T13:00:00Z")), true);
assert.equal(shouldRefreshRates(null), true);
const failed: RateSnapshot = { ...fresh, feed: "unavailable", checkedAt: "2026-12-01T00:00:00Z" };
const published = toPublicMortgageRates(failed, 6.75, Date.parse("2026-12-18T00:00:00Z"));
assert.equal(published.feed, "unavailable");
assert.equal(published.fallback, 6.75);
assert.equal(published.rates[0]?.rate, 6.2);
assert.equal(published.rates[0]?.stale, false);
assert.equal(toPublicMortgageRates(null, null).fallback, null);
assert.equal(validFallbackRate(0), null);
assert.equal(validFallbackRate(31), null);
assert.equal(validFallbackRate(Number.NaN), null);
assert.equal(parseFallbackMetadata({ rate: 6.75, kind: "fallback" }), 6.75);
assert.equal(parseFallbackMetadata({ kind: "fallback" }), null);
const roundTrip = parseRateSnapshot(JSON.stringify(fresh));
assert.equal(roundTrip?.quotes[0]?.observedOn, "2026-12-16");
assert.equal(parseRateSnapshot("{"), null);

{
  let fetches = 0;
  let release: (value: number) => void = () => {};
  const gate = new Promise<number>((resolve) => {
    release = resolve;
  });
  const slot: { current: Promise<number> | null } = { current: null };
  const first = singleFlight(slot, () => {
    fetches += 1;
    return gate;
  });
  const second = singleFlight(slot, () => {
    fetches += 1;
    return Promise.resolve(2);
  });
  assert.equal(first, second);
  assert.equal(fetches, 1);
  release(1);
}

const href = mortgageCentreHref({ ...sample, manual: true, condo: 0, maintenance: 0 });
assert.equal(href.includes("income"), false);
assert.equal(href.includes("manual=1"), true);
assert.equal(readMortgageQuery({ price: "800000", manual: "1", rate: "4.1", years: "25" }).manual, true);
assert.equal(readMortgageQuery({ rate: "4.1" }).manual, false);
assert.equal(readMortgageQuery({ years: "18" }).years, undefined);

const centre = readFileSync(new URL("../src/components/mortgage/MortgageCentre.tsx", import.meta.url), "utf8");
const listing = readFileSync(new URL("../src/components/listings/ListingDetailView.tsx", import.meta.url), "utf8");
const home = readFileSync(new URL("../src/components/templates/signature-portal/SignaturePortalHome.tsx", import.meta.url), "utf8");
const theme = readFileSync(new URL("../src/components/tenancy/TenantThemeStyle.tsx", import.meta.url), "utf8");
assert.equal(centre.includes("4.50"), false);
assert.equal(centre.includes("Bruce"), false);
assert.equal(centre.includes("if (manual) return;"), true);
assert.equal(centre.includes("BANK_OF_CANADA_POSTED_RATES_URL"), true);
const failedStale: RateSnapshot = {
  quotes: [{ ...newer, observedOn: "2026-11-01" }],
  checkedAt: "2026-11-01T00:00:00Z",
  attemptedAt: "2026-12-18T12:00:00Z",
  feed: "unavailable",
};
const staleFailure = toPublicMortgageRates(failedStale, 6.75, Date.parse("2026-12-18T12:00:00Z"));
assert.equal(staleFailure.feed, "unavailable");
assert.equal(staleFailure.fallback, 6.75);
assert.equal(staleFailure.rates[0]?.rate, 6.2);
assert.equal(staleFailure.rates[0]?.stale, true);
assert.equal(shouldRefreshRates(failedStale, Date.parse("2026-12-18T12:30:00Z")), false);
assert.equal(listing.includes("SignaturePortalMortgageCalculator"), false);
assert.equal(listing.includes('transactionType !== "LEASE"'), true);
assert.equal(listing.includes("<MortgageCentre"), true);
assert.equal(home.includes("<MortgageCentre compact"), true);
assert.equal(theme.includes("--mortgage-primary"), true);
assert.equal(theme.includes("Bruce"), false);

console.log("PASS: mortgage centre payment, premium, amortization, closing costs, rates, fallback, and shared surfaces.");
