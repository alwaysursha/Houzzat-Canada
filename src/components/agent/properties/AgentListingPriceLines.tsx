"use client";

import { presentTransactionPrice } from "@/lib/agent/properties/transaction-price";
import type { AgentListingCard } from "@/lib/agent/properties/types";

export function AgentListingPriceLines({
  listing,
  detail = false,
}: {
  listing: Pick<
    AgentListingCard,
    "status" | "transactionType" | "listPrice" | "soldPrice" | "soldAt"
  >;
  detail?: boolean;
}) {
  const price = presentTransactionPrice(listing);
  if (!price.primaryAmount && !price.unavailable) return null;

  if (!detail) {
    return (
      <div>
        <p className="text-sm font-semibold text-ink">
          {price.primaryAmount ?? price.unavailable}
        </p>
        {price.secondaryAmount ? (
          <p className="text-xs text-ink/55">
            {price.secondaryLabel} {price.secondaryAmount}
          </p>
        ) : price.unavailable && price.primaryAmount ? (
          <p className="text-xs text-ink/55">{price.unavailable}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {price.primaryLabel ? (
        <p className="text-[11px] font-medium uppercase tracking-wide text-ink/45">
          {price.primaryLabel}
        </p>
      ) : null}
      <p className="text-2xl font-semibold text-ink">
        {price.primaryAmount ?? price.unavailable}
      </p>
      {price.secondaryAmount ? (
        <p className="text-sm text-ink/60">
          {price.secondaryLabel} {price.secondaryAmount}
        </p>
      ) : null}
      {price.comparison ? (
        <p className="text-sm text-ink/60">{price.comparison}</p>
      ) : null}
      {price.percentOfAsking ? (
        <p className="text-xs text-ink/45">{price.percentOfAsking}</p>
      ) : null}
      {price.closedOn ? (
        <p className="text-xs text-ink/45">{price.closedOn}</p>
      ) : null}
    </div>
  );
}
