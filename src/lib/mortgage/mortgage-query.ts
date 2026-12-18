import type { MortgageInput } from "@/lib/mortgage/mortgage-engine";
import {
  MORTGAGE_CENTRE_PATH,
  isMortgageYearOption,
  type MortgageYearOption,
} from "@/lib/mortgage/mortgage-public";

export type MortgageQuery = {
  price?: number;
  down?: number;
  rate?: number;
  years?: MortgageYearOption;
  manual: boolean;
  tax?: number;
  insurance?: number;
  utilities?: number;
  condo?: number;
  maintenance?: number;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function finite(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function readMortgageQuery(
  params: Record<string, string | string[] | undefined>,
): MortgageQuery {
  const years = finite(first(params.years));
  const manual = first(params.manual) === "1";
  const rate = finite(first(params.rate));
  return {
    price: finite(first(params.price)),
    down: finite(first(params.down)),
    rate: manual && rate != null && rate >= 0 && rate <= 30 ? rate : undefined,
    years: years != null && isMortgageYearOption(years) ? years : undefined,
    manual: manual && rate != null && rate >= 0 && rate <= 30,
    tax: finite(first(params.tax)),
    insurance: finite(first(params.insurance)),
    utilities: finite(first(params.utilities)),
    condo: finite(first(params.condo)),
    maintenance: finite(first(params.maintenance)),
  };
}

function setAmount(params: URLSearchParams, key: string, value: number | undefined) {
  if (value == null || !Number.isFinite(value) || value < 0) return;
  params.set(key, String(Math.round(value * 100) / 100));
}

/** Share price, down payment, amortization, and a manual rate. Income and debts stay off the URL. */
export function mortgageCentreHref(
  input: Pick<MortgageInput, "price" | "down" | "rate" | "years" | "tax" | "insurance" | "utilities" | "condo" | "maintenance"> & {
    manual: boolean;
  },
): string {
  const params = new URLSearchParams();
  setAmount(params, "price", input.price);
  setAmount(params, "down", input.down);
  if (isMortgageYearOption(input.years)) params.set("years", String(input.years));
  if (input.manual && Number.isFinite(input.rate)) {
    params.set("manual", "1");
    setAmount(params, "rate", input.rate);
  }
  setAmount(params, "tax", input.tax);
  setAmount(params, "insurance", input.insurance);
  setAmount(params, "utilities", input.utilities);
  setAmount(params, "condo", input.condo);
  setAmount(params, "maintenance", input.maintenance);
  const query = params.toString();
  return query ? `${MORTGAGE_CENTRE_PATH}?${query}` : MORTGAGE_CENTRE_PATH;
}
