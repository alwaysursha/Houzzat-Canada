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

const HERO_INPUT_CLASS =
  "h-12 w-full rounded-xl border-0 bg-transparent !pl-11 !pr-10 text-base text-[#101B2D] shadow-none placeholder:text-[#5D6873] md:h-14 md:!pl-12";
const HEADER_INPUT_CLASS =
  "h-9 rounded-md border-0 bg-transparent !pl-10 !pr-9 text-[15px] text-[#101B2D] shadow-none placeholder:text-[#5D6873] focus-visible:ring-0";

export function SignaturePortalHeroSearch({
  appearance = "hero",
  visible = true,
}: {
  appearance?: "hero" | "header";
  /** Header search is hidden until the hero scrolls away. */
  visible?: boolean;
}) {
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

  const header = appearance === "header";

  return (
    <form
      onSubmit={onSubmit}
      data-portal-anchor=""
      className={
        header
          ? "flex w-full items-center gap-2 rounded-md border border-[#DADCE0] bg-white/95 p-1 shadow-sm"
          : "w-full rounded-2xl bg-white p-2 shadow-[0_10px_30px_rgb(16_27_45/18%)] sm:p-2.5"
      }
    >
      <div className={header ? "contents" : "flex flex-col gap-2 md:flex-row md:items-stretch"}>
        <div className="min-w-0 flex-1">
          <LazyAddressAutocomplete
            initialQuery={query}
            fillOnly
            matchShellWidth
            portalDesktopSuggestions
            placeholder="Address, city, or MLS®"
            iconClassName="text-ink/40"
            // Important left padding beats the shared field padding, which otherwise sits the text on the icon.
            inputClassName={header ? HEADER_INPUT_CLASS : HERO_INPUT_CLASS}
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
          tabIndex={header && !visible ? -1 : 0}
          className={
            header
              ? "hidden h-9 shrink-0 items-center justify-center self-center rounded-md bg-[#142B42] px-4 text-sm font-semibold leading-none text-white hover:bg-[#203D58] sm:inline-flex"
              : "h-12 w-full shrink-0 rounded-xl bg-[#142B42] px-6 text-sm font-semibold tracking-wide text-white hover:bg-[#203D58] md:h-auto md:w-auto md:min-w-[8.5rem] md:self-stretch"
          }
        >
          Search
        </button>
      </div>
    </form>
  );
}
