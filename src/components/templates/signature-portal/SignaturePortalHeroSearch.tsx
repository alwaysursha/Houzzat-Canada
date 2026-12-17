"use client";

import { FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LazyAddressAutocomplete } from "@/components/listings/LazyAddressAutocomplete";
import { routeFreeTextInventorySearch } from "@/lib/listings/unified-search-route";
import { pushHref } from "@/lib/listings/navigate-listing";
import { pushLocalRecentSearch } from "@/lib/listings/recent-searches-local";
import { shouldUseExplicitPlace } from "@/lib/listings/parse-search-query";
import type { AutocompleteSuggestion } from "@/lib/listings/types";

type Tab = "buy" | "lease" | "sold";

const TABS: { id: Tab; label: string }[] = [
  { id: "buy", label: "Buy" },
  { id: "lease", label: "Lease" },
  { id: "sold", label: "Sold" },
];

const PROPERTY_TYPES = [
  { value: "", label: "Property type" },
  { value: "DETACHED", label: "Detached" },
  { value: "SEMI_DETACHED", label: "Semi-detached" },
  { value: "TOWNHOUSE", label: "Townhouse" },
  { value: "CONDO_APT", label: "Condo apartment" },
  { value: "CONDO_TOWNHOUSE", label: "Condo townhouse" },
] as const;

export function SignaturePortalHeroSearch() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("buy");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<AutocompleteSuggestion | null>(null);
  const explicitPlaceRef = useRef(false);
  const [propertyType, setPropertyType] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [beds, setBeds] = useState("");
  const [baths, setBaths] = useState("");
  const [city, setCity] = useState("");

  function go(href: string, label: string) {
    pushLocalRecentSearch({ label, href });
    pushHref(router, href);
  }

  function applyFilters(params: URLSearchParams) {
    if (tab === "lease") params.set("transactionType", "LEASE");
    else params.set("transactionType", "SALE");
    if (tab === "sold") params.set("status", "SOLD");
    else if (tab === "buy") params.set("status", "ACTIVE");
    if (propertyType) params.set("propertyType", propertyType);
    if (minPrice) params.set("minPrice", minPrice);
    if (maxPrice) params.set("maxPrice", maxPrice);
    if (beds) params.set("minBeds", beds);
    if (baths) params.set("minBaths", baths);
    if (city.trim()) params.set("city", city.trim());
    return params;
  }

  async function runSearch(rawQuery = query) {
    const q = rawQuery.trim();
    if (
      selected &&
      shouldUseExplicitPlace(explicitPlaceRef.current)
    ) {
      if (selected.mlsNumber) {
        go(selected.href ?? `/listing/${selected.mlsNumber}`, selected.label);
        return;
      }
      if (selected.href && tab === "buy") {
        go(selected.href, selected.label);
        return;
      }
      const params = applyFilters(new URLSearchParams());
      if (selected.city && !city.trim()) params.set("city", selected.city);
      if (selected.community) params.set("community", selected.community);
      go(`/search?${params.toString()}`, selected.label);
      return;
    }
    if (!q) {
      go(`/search?${applyFilters(new URLSearchParams()).toString()}`, "Search");
      return;
    }
    const routed = await routeFreeTextInventorySearch(q, {
      transactionType: tab === "lease" ? "LEASE" : "SALE",
    });
    const url = new URL(routed.href, "http://local");
    applyFilters(url.searchParams);
    go(`${url.pathname}?${url.searchParams.toString()}`, q);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void runSearch();
  }

  return (
    <form onSubmit={onSubmit} className="rounded-2xl bg-white p-3 shadow-[0_2px_8px_rgb(16_27_45/8%)] sm:p-4">
      <div className="mb-3 flex gap-2" role="tablist" aria-label="Search type">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ${
              tab === item.id
                ? "bg-[#142B42] text-white"
                : "bg-[#F7F5F2] text-[#101B2D]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="min-w-0 flex-1">
          <LazyAddressAutocomplete
            initialQuery={query}
            fillOnly
            transactionType={tab === "lease" ? "LEASE" : "SALE"}
            placeholder="Search by address, neighbourhood or MLS® number"
            inputClassName="h-12 w-full rounded-lg border border-[#DADCE0] bg-white px-3 text-sm text-[#101B2D]"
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
                go(suggestion.href, "Near me");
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
          className="h-12 rounded-lg bg-[#142B42] px-6 text-sm font-semibold text-white hover:bg-[#203D58]"
        >
          Search
        </button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        <label className="sr-only" htmlFor="sp-type">Property type</label>
        <select
          id="sp-type"
          value={propertyType}
          onChange={(event) => setPropertyType(event.target.value)}
          className="h-10 rounded-lg border border-[#DADCE0] bg-white px-2 text-sm"
        >
          {PROPERTY_TYPES.map((option) => (
            <option key={option.value || "any"} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="sp-min">Minimum price</label>
        <input
          id="sp-min"
          inputMode="numeric"
          placeholder="Min price"
          value={minPrice}
          onChange={(event) => setMinPrice(event.target.value.replace(/[^\d]/g, ""))}
          className="h-10 rounded-lg border border-[#DADCE0] px-2 text-sm"
        />
        <label className="sr-only" htmlFor="sp-max">Maximum price</label>
        <input
          id="sp-max"
          inputMode="numeric"
          placeholder="Max price"
          value={maxPrice}
          onChange={(event) => setMaxPrice(event.target.value.replace(/[^\d]/g, ""))}
          className="h-10 rounded-lg border border-[#DADCE0] px-2 text-sm"
        />
        <label className="sr-only" htmlFor="sp-beds">Bedrooms</label>
        <select
          id="sp-beds"
          value={beds}
          onChange={(event) => setBeds(event.target.value)}
          className="h-10 rounded-lg border border-[#DADCE0] bg-white px-2 text-sm"
        >
          <option value="">Bedrooms</option>
          {["1", "2", "3", "4", "5"].map((value) => (
            <option key={value} value={value}>{value}+ beds</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="sp-baths">Bathrooms</label>
        <select
          id="sp-baths"
          value={baths}
          onChange={(event) => setBaths(event.target.value)}
          className="h-10 rounded-lg border border-[#DADCE0] bg-white px-2 text-sm"
        >
          <option value="">Bathrooms</option>
          {["1", "2", "3", "4"].map((value) => (
            <option key={value} value={value}>{value}+ baths</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="sp-city">Location</label>
        <input
          id="sp-city"
          placeholder="Location"
          value={city}
          onChange={(event) => setCity(event.target.value)}
          className="h-10 rounded-lg border border-[#DADCE0] px-2 text-sm"
        />
      </div>
    </form>
  );
}
