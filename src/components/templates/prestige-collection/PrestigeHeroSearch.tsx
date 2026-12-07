"use client";

import { useState } from "react";
import styles from "./prestige-collection.module.css";

const TABS = [
  { id: "buy", label: "Buy", transactionType: "SALE", segment: "", status: "" },
  { id: "rent", label: "Rent", transactionType: "LEASE", segment: "", status: "" },
  { id: "commercial", label: "Commercial", transactionType: "SALE", segment: "COMMERCIAL", status: "" },
  { id: "sold", label: "Sold", transactionType: "SALE", segment: "", status: "SOLD" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export function PrestigeHeroSearch() {
  const [tab, setTab] = useState<TabId>("buy");
  const current = TABS.find((item) => item.id === tab) ?? TABS[0];

  return (
    <form className={styles.searchBox} action="/search">
      <div className={styles.tabs} role="tablist" aria-label="Search category">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={item.id === tab ? `${styles.tab} ${styles.tabOn}` : styles.tab}
            aria-pressed={item.id === tab}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className={styles.searchRow}>
        <input type="search" name="q" aria-label="Search properties" placeholder="City, neighbourhood, address, or description" autoComplete="off" />
        <input type="hidden" name="transactionType" value={current.transactionType} />
        {current.segment ? <input type="hidden" name="segment" value={current.segment} /> : null}
        {current.status ? <input type="hidden" name="status" value={current.status} /> : null}
        <div className={styles.prices}>
          <label>Min<input name="minPrice" inputMode="numeric" aria-label="Minimum price" /></label>
          <label>Max<input name="maxPrice" inputMode="numeric" aria-label="Maximum price" /></label>
        </div>
        <button className={styles.button} type="submit">Search</button>
      </div>
    </form>
  );
}
