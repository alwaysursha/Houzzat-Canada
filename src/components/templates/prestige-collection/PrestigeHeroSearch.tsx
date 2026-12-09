"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PrestigeSuggestedSearch } from "@/lib/tenancy/templates/prestige-workspace-content";
import styles from "./prestige-collection.module.css";

const TABS = [
  { id: "buy", label: "Buy", transactionType: "SALE", segment: "", status: "" },
  { id: "rent", label: "Rent", transactionType: "LEASE", segment: "", status: "" },
  { id: "commercial", label: "Commercial", transactionType: "SALE", segment: "COMMERCIAL", status: "" },
  { id: "sold", label: "Sold", transactionType: "SALE", segment: "", status: "SOLD" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function searchHref(tab: (typeof TABS)[number], query: string, min: string, max: string) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  params.set("transactionType", tab.transactionType);
  if (tab.segment) params.set("segment", tab.segment);
  if (tab.status) params.set("status", tab.status);
  const minPrice = min.replace(/[^\d]/g, "");
  const maxPrice = max.replace(/[^\d]/g, "");
  if (minPrice) params.set("minPrice", minPrice);
  if (maxPrice) params.set("maxPrice", maxPrice);
  return `/search?${params.toString()}`;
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
  const current = TABS.find((item) => item.id === tab);
  const chips = suggestions.slice(0, 3);
  if (!current) return null;

  const go = () => {
    router.push(searchHref(current, query, min, max));
  };

  return (
    <form
      className={styles.searchBox}
      role="search"
      aria-label="Search properties"
      onSubmit={(event) => {
        event.preventDefault();
        go();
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
          <svg viewBox="0 0 18 18" className={styles.searchIcon} aria-hidden="true">
            <circle cx="7.5" cy="7.5" r="5.8" fill="none" stroke="currentColor" strokeWidth="1.2" />
            <path d="m12 12 4.4 4.4" fill="none" stroke="currentColor" strokeWidth="1.2" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search properties"
            placeholder="Search by city, neighbourhood, address or describe your ideal home..."
            autoComplete="off"
          />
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
