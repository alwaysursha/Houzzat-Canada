/**
 * Status-aware price copy for authorized agent listing payloads.
 * Uses listPrice and soldPrice already on the listing. Does not invent a close price.
 */

export type TransactionPriceInput = {
  status: string | null | undefined;
  transactionType: string | null | undefined;
  listPrice: number | null | undefined;
  soldPrice: number | null | undefined;
  soldAt?: string | null;
};

export type TransactionPriceView = {
  primaryLabel: string | null;
  primaryAmount: string | null;
  secondaryLabel: string | null;
  secondaryAmount: string | null;
  unavailable: string | null;
  comparison: string | null;
  percentOfAsking: string | null;
  closedOn: string | null;
};

const ASKING_ONLY = new Set(["EXPIRED", "TERMINATED", "SUSPENDED"]);

function positiveAmount(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

function money(amount: number, lease: boolean): string {
  const formatted = new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: 0,
  }).format(amount);
  return lease ? `${formatted}/mo` : formatted;
}

function closedOnLabel(status: string, soldAt: string | null | undefined): string | null {
  if (!soldAt) return null;
  const date = new Date(soldAt);
  if (Number.isNaN(date.getTime())) return null;
  const formatted = date.toLocaleDateString("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  return status === "LEASED" ? `Leased ${formatted}` : `Sold ${formatted}`;
}

function comparisonCopy(
  closed: number,
  asking: number,
  lease: boolean,
): { comparison: string; percentOfAsking: string } | null {
  if (asking <= 0 || closed <= 0) return null;
  const percent = Math.round((closed / asking) * 1000) / 10;
  if (!Number.isFinite(percent)) return null;
  const percentOfAsking = `${percent.toFixed(1)}% of asking price`;
  if (closed === asking) {
    return { comparison: "At asking", percentOfAsking };
  }
  const delta = Math.abs(asking - closed);
  const direction = closed > asking ? "above asking" : "below asking";
  return {
    comparison: `${money(delta, lease)} ${direction}`,
    percentOfAsking,
  };
}

export function presentTransactionPrice(
  input: TransactionPriceInput,
): TransactionPriceView {
  const status = (input.status ?? "").toUpperCase();
  const lease = (input.transactionType ?? "").toUpperCase() === "LEASE" || status === "LEASED";
  const asking = positiveAmount(input.listPrice);
  const closed = positiveAmount(input.soldPrice);
  const askingText = asking != null ? money(asking, lease) : null;

  if (status === "SOLD" || status === "LEASED") {
    const primaryLabel = status === "LEASED" ? "Leased Price" : "Sold Price";
    const unavailable =
      status === "LEASED" ? "Leased price unavailable" : "Sold price unavailable";
    if (closed == null) {
      return {
        primaryLabel: askingText ? "Asking Price" : null,
        primaryAmount: askingText,
        secondaryLabel: null,
        secondaryAmount: null,
        unavailable,
        comparison: null,
        percentOfAsking: null,
        closedOn: closedOnLabel(status, input.soldAt),
      };
    }
    const compared =
      asking != null ? comparisonCopy(closed, asking, lease) : null;
    return {
      primaryLabel,
      primaryAmount: money(closed, lease),
      secondaryLabel: askingText ? "Asking Price" : null,
      secondaryAmount: askingText,
      unavailable: null,
      comparison: compared?.comparison ?? null,
      percentOfAsking: compared?.percentOfAsking ?? null,
      closedOn: closedOnLabel(status, input.soldAt),
    };
  }

  return {
    primaryLabel: ASKING_ONLY.has(status) && askingText ? "Asking Price" : null,
    primaryAmount: askingText,
    secondaryLabel: null,
    secondaryAmount: null,
    unavailable: null,
    comparison: null,
    percentOfAsking: null,
    closedOn: null,
  };
}
