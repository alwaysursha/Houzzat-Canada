"use client";

import { FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LazyAddressAutocomplete } from "@/components/listings/LazyAddressAutocomplete";
import { routeFreeTextInventorySearch } from "@/lib/listings/unified-search-route";
import { pushHref } from "@/lib/listings/navigate-listing";
import { pushLocalRecentSearch } from "@/lib/listings/recent-searches-local";
import { shouldUseExplicitPlace } from "@/lib/listings/parse-search-query";
import type { AutocompleteSuggestion } from "@/lib/listings/types";

function universalSearchHref(href: string, query: string): string {
  const url = new URL(href, "http://local");
  if (url.pathname !== "/search") {
    return `${url.pathname}${url.search}`;
  }
  if (!url.searchParams.get("transactionType")) {
    url.searchParams.set("transactionType", "ALL");
  }
  const trimmed = query.trim();
  if (
    trimmed &&
    !url.searchParams.get("q") &&
    (url.searchParams.get("city") ||
      url.searchParams.get("cities") ||
      url.searchParams.get("community") ||
      url.searchParams.get("communities"))
  ) {
    // City/community hrefs drop leftover q, which would keep results on-market.
    // Restoring the typed place keeps authorized historical matches searchable.
    url.searchParams.set("q", trimmed);
  }
  const qs = url.searchParams.toString();
  return qs ? `${url.pathname}?${qs}` : url.pathname;
}

export function SignaturePortalHeroSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<AutocompleteSuggestion | null>(null);
  const explicitPlaceRef = useRef(false);

  function go(href: string, label: string) {
    pushLocalRecentSearch({ label, href });
    pushHref(router, href);
  }

  async function runSearch(rawQuery = query) {
    const q = rawQuery.trim();
    if (selected && shouldUseExplicitPlace(explicitPlaceRef.current)) {
      if (selected.mlsNumber) {
        go(selected.href ?? `/listing/${selected.mlsNumber}`, selected.label);
        return;
      }
      if (selected.href?.startsWith("/listing/")) {
        go(selected.href, selected.label);
        return;
      }
      const params = new URLSearchParams();
      params.set("transactionType", "ALL");
      if (selected.city) params.set("city", selected.city);
      if (selected.community) params.set("community", selected.community);
      if (selected.lat != null && selected.lng != null) {
        params.set("lat", String(selected.lat));
        params.set("lng", String(selected.lng));
      }
      const placeQuery = selected.label.trim() || q;
      if (placeQuery) params.set("q", placeQuery);
      go(`/search?${params.toString()}`, selected.label);
      return;
    }
    if (selected?.mlsNumber) {
      go(selected.href ?? `/listing/${selected.mlsNumber}`, selected.label);
      return;
    }
    if (!q) {
      go("/search?transactionType=ALL", "Search");
      return;
    }
    const routed = await routeFreeTextInventorySearch(q, {
      transactionType: "ALL",
    });
    go(universalSearchHref(routed.href, q), q);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void runSearch();
  }

  return (
    <form
      onSubmit={onSubmit}
      className="w-full rounded-2xl bg-white p-2 shadow-[0_10px_30px_rgb(16_27_45/18%)] sm:p-2.5"
    >
      <div className="flex flex-col gap-2 md:flex-row md:items-stretch">
        <div className="min-w-0 flex-1">
          <LazyAddressAutocomplete
            initialQuery={query}
            fillOnly
            matchShellWidth
            placeholder="Address, city, or MLS®"
            iconClassName="text-ink/40"
            // Important left padding beats the shared field padding, which otherwise sits the text on the icon.
            inputClassName="h-12 w-full rounded-xl border-0 bg-transparent !pl-11 !pr-10 text-base text-[#101B2D] shadow-none placeholder:text-[#5D6873] md:h-14 md:!pl-12"
            onQueryChange={(value) => {
              setQuery(value);
              explicitPlaceRef.current = false;
              setSelected(null);
            }}
            onPlaceSelect={(suggestion) => {
              setSelected(suggestion);
              explicitPlaceRef.current =
                suggestion.type === "place" && !suggestion.action;
              setQuery(suggestion.label);
              if (suggestion.action === "near_me" && suggestion.href) {
                go(universalSearchHref(suggestion.href, ""), "Near me");
              }
            }}
            onSearchSubmit={(value) => {
              setQuery(value);
              void runSearch(value);
            }}
          />
        </div>
        <button
          type="submit"
          className="h-12 w-full shrink-0 rounded-xl bg-[#142B42] px-6 text-sm font-semibold tracking-wide text-white hover:bg-[#203D58] md:h-auto md:w-auto md:min-w-[8.5rem] md:self-stretch"
        >
          Search
        </button>
      </div>
    </form>
  );
}
