"use client";

import { AgentListingPriceLines } from "@/components/agent/properties/AgentListingPriceLines";
import { AgentShortlistButton } from "@/components/agent/properties/AgentShortlistButton";
import {
  formatAgentListingAddress,
  formatAgentListingBeds,
} from "@/lib/agent/properties/transaction-price";
import type { AgentListingCard } from "@/lib/agent/properties/types";
import { cn } from "@/lib/utils";

export function AgentPropertyCard({
  listing,
  selected,
  saved,
  pending,
  onOpen,
  onToggleSelect,
  onToggleShortlist,
}: {
  listing: AgentListingCard;
  selected: boolean;
  saved: boolean;
  pending: boolean;
  onOpen: (listing: AgentListingCard) => void;
  onToggleSelect: (mls: string) => void;
  onToggleShortlist: (mls: string) => void;
}) {
  return (
    <article
      className={cn(
        "min-w-0 overflow-hidden rounded-2xl border bg-surface shadow-sm transition",
        selected ? "border-teal-700 ring-2 ring-teal-700/20" : "border-line",
      )}
    >
      <div className="relative aspect-[16/10] bg-mist">
        <button
          type="button"
          onClick={() => onOpen(listing)}
          className="block h-full w-full"
        >
          {listing.primaryImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={listing.primaryImageUrl}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-ink/40">
              No photo
            </div>
          )}
        </button>
        <button
          type="button"
          aria-pressed={selected}
          aria-label={selected ? "Deselect property" : "Select property"}
          onClick={() => onToggleSelect(listing.mlsNumber)}
          className={cn(
            "absolute left-3 top-3 flex h-7 w-7 items-center justify-center rounded-md border text-xs font-semibold",
            selected
              ? "border-teal-700 bg-teal-700 text-white"
              : "border-white/80 bg-white/90 text-ink/40",
          )}
        >
          {selected ? "✓" : ""}
        </button>
        <div className="absolute right-3 top-3">
          <AgentShortlistButton
            saved={saved}
            pending={pending}
            compact
            onPress={() => onToggleShortlist(listing.mlsNumber)}
          />
        </div>
      </div>
      <button
        type="button"
        onClick={() => onOpen(listing)}
        className="block w-full space-y-1.5 p-3 text-left"
      >
        <p className="line-clamp-2 text-sm font-medium text-ink">
          {formatAgentListingAddress(listing)}
        </p>
        <AgentListingPriceLines listing={listing} />
        <p className="text-xs text-ink/55">
          {formatAgentListingBeds(listing)} bed · {listing.baths} bath · MLS{" "}
          {listing.mlsNumber}
        </p>
        {listing.timingLabel ? (
          <p className="text-xs text-ink/45">{listing.timingLabel}</p>
        ) : null}
        {listing.brokerageName ? (
          <p className="truncate text-[11px] text-ink/40">
            {listing.brokerageName}
          </p>
        ) : null}
      </button>
    </article>
  );
}
