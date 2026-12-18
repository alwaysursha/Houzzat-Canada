/** Client-safe Mortgage Centre constants. No tenant names and no supplier calls. */

export const MORTGAGE_CENTRE_PATH = "/mortgage-calculator";

export const BANK_OF_CANADA_POSTED_RATES_URL =
  "https://www.bankofcanada.ca/rates/banking-and-financial-statistics/posted-interest-rates-offered-by-chartered-banks/";

export const ONTARIO_LAND_TRANSFER_TAX_URL =
  "https://www.ontario.ca/document/land-transfer-tax/calculating-land-transfer-tax";

export const TORONTO_LAND_TRANSFER_TAX_URL =
  "https://www.toronto.ca/services-payments/property-taxes-utilities/land-transfer-2/";

export const SERIES = {
  oneYear: "V80691333",
  threeYear: "V80691334",
  fiveYear: "V80691335",
} as const;

export type RateTerm = keyof typeof SERIES;

export const MORTGAGE_YEAR_OPTIONS = [10, 15, 20, 25, 30] as const;
export type MortgageYearOption = (typeof MORTGAGE_YEAR_OPTIONS)[number];

export type PublicMortgageRate = {
  term: RateTerm;
  rate: number;
  observedOn: string;
  checkedAt: string;
  source: "Bank of Canada";
  kind: "posted benchmark";
  stale: boolean;
};

export type PublicMortgageRates = {
  rates: PublicMortgageRate[];
  fallback: number | null;
  feed: "ok" | "unavailable";
};

export function isMortgageYearOption(value: number): value is MortgageYearOption {
  return (MORTGAGE_YEAR_OPTIONS as readonly number[]).includes(value);
}
