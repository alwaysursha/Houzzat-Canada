"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LazyAddressAutocomplete } from "@/components/listings/LazyAddressAutocomplete";
import { pushHref } from "@/lib/listings/navigate-listing";
import { pushLocalRecentSearch } from "@/lib/listings/recent-searches-local";
import { routeFreeTextInventorySearch } from "@/lib/listings/unified-search-route";
import type { PrestigeSuggestedSearch } from "@/lib/tenancy/templates/prestige-workspace-content";
import type { AutocompleteSuggestion } from "@/lib/listings/types";
import styles from "./prestige-collection.module.css";

const TABS = [
  { id: "buy", label: "Buy", transactionType: "SALE", segment: "", status: "" },
  { id: "rent", label: "Rent", transactionType: "LEASE", segment: "", status: "" },
  { id: "commercial", label: "Commercial", transactionType: "SALE", segment: "COMMERCIAL", status: "" },
  { id: "sold", label: "Sold", transactionType: "SALE", segment: "", status: "SOLD" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type SearchTab = (typeof TABS)[number];

function decorateSearchHref(href: string, tab: SearchTab, min: string, max: string) {
  const path = href.split("?")[0] ?? href;
  if (path !== "/search") return href;
  const url = new URL(href, "https://houzzat.local");
  url.searchParams.set("transactionType", tab.transactionType);
  if (tab.segment) url.searchParams.set("segment", tab.segment);
  if (tab.status) url.searchParams.set("status", tab.status);
  const minPrice = min.replace(/[^\d]/g, "");
  const maxPrice = max.replace(/[^\d]/g, "");
  if (minPrice) url.searchParams.set("minPrice", minPrice);
  if (maxPrice) url.searchParams.set("maxPrice", maxPrice);
  const search = url.searchParams.toString();
  return search ? `${url.pathname}?${search}` : url.pathname;
}

export function PrestigeHeroSearch({
  territory,
  suggestions,
}: {
  territory: string;
  suggestions: PrestigeSuggestedSearch[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("buy");
  const [query, setQuery] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [pricesOpen, setPricesOpen] = useState(false);
  const priceId = useId();
  const current = TABS.find((item) => item.id === tab) ?? TABS[0];
  const chips = suggestions.slice(0, 3);

  function openHref(href: string, label: string) {
    const next = decorateSearchHref(href, current, min, max);
    if (label.trim()) pushLocalRecentSearch({ label: label.trim(), href: next });
    pushHref(router, next);
  }

  async function runSearch(raw?: string) {
    const q = (raw ?? query).trim();
    const routed = await routeFreeTextInventorySearch(q, {
      transactionType: current.transactionType,
    });
    openHref(routed.href, q || current.label);
  }

  function onSearchPlace(suggestion: AutocompleteSuggestion) {
    setQuery(suggestion.label);
    if (suggestion.mlsNumber) {
      openHref(
        suggestion.href ?? `/listing/${encodeURIComponent(suggestion.mlsNumber)}`,
        suggestion.label,
      );
      return;
    }
    if (suggestion.href) {
      openHref(suggestion.href, suggestion.label);
      return;
    }
    void runSearch(suggestion.label);
  }

  return (
    <form
      className={styles.searchBox}
      role="search"
      aria-label="Search properties"
      onSubmit={(event) => {
        event.preventDefault();
        void runSearch();
      }}
    >
      <div className={styles.tabRow}>
        <div className={styles.tabs} role="group" aria-label="Search category">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={[styles.tab, item.id === tab ? styles.tabOn : "", item.id === "sold" ? styles.soldTab : ""].filter(Boolean).join(" ")}
              aria-pressed={item.id === tab}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
          <Link href="/home-valuation" className={`${styles.tab} ${styles.sellTab}`}>
            Sell
          </Link>
        </div>
        <span className={styles.tabNote}>{territory}</span>
      </div>
      <div className={styles.searchBody}>
        <div className={styles.searchField}>
          <div className={styles.searchAutocomplete}>
            <LazyAddressAutocomplete
              key={current.id}
              initialQuery={query}
              onQueryChange={setQuery}
              onSearchSubmit={(value) => {
                void runSearch(value);
              }}
              onPlaceSelect={onSearchPlace}
              source="listings"
              transactionType={current.transactionType}
              menuTone="prestige"
              portalDesktopSuggestions
              closeWhenHiddenBehindHeader
              placeholder="Search by city, neighbourhood, address or describe your ideal home..."
              className="h-full"
              inputClassName="h-full rounded-none border-0 bg-transparent pl-10 text-base text-inherit shadow-none placeholder:text-[rgba(155,151,142,0.45)] focus-visible:ring-0"
              iconClassName={styles.searchIcon}
            />
          </div>
          <button className={styles.searchSubmit} type="submit">
            <span>Search</span>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M1 8h14M9 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          </button>
        </div>
        <button
          type="button"
          className={styles.priceToggle}
          aria-expanded={pricesOpen}
          aria-controls={priceId}
          onClick={() => setPricesOpen((open) => !open)}
        >
          {pricesOpen ? "Hide price" : "Price range"}
        </button>
        <div id={priceId} className={pricesOpen ? `${styles.priceRow} ${styles.priceRowOpen}` : styles.priceRow}>
          <span>Price</span>
          <label>
            Min
            <span>$</span>
            <input value={min} onChange={(event) => setMin(event.target.value)} inputMode="numeric" placeholder="No min" aria-label="Minimum price" />
          </label>
          <span aria-hidden="true">—</span>
          <label>
            Max
            <span>$</span>
            <input value={max} onChange={(event) => setMax(event.target.value)} inputMode="numeric" placeholder="No max" aria-label="Maximum price" />
          </label>
          <span className={styles.priceNote}>Enter to search</span>
        </div>
      </div>
      {chips.length > 0 ? (
        <div className={styles.suggestRow}>
          <span>Try</span>
          {chips.map((chip) => (
            <button key={chip.href} type="button" onClick={() => router.push(chip.href)}>
              {chip.label}
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M1 8h14M9 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.2" />
              </svg>
            </button>
          ))}
        </div>
      ) : null}
    </form>
  );
}
