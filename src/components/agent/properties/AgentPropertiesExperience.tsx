"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AgentLeadPicker, type AgentLeadPickerRow } from "@/components/agent/properties/AgentLeadPicker";
import { AgentPropertiesMap } from "@/components/agent/properties/AgentPropertiesMap";
import { AgentPropertyCard } from "@/components/agent/properties/AgentPropertyCard";
import { AgentPropertyDetailModal } from "@/components/agent/properties/AgentPropertyDetailModal";
import { AgentViewingPlanner } from "@/components/agent/properties/AgentViewingPlanner";
import {
  AGENT_STATUS_TAGS,
  statusForTransaction,
  statusTagEnabled,
  statusTagSelected,
} from "@/lib/agent/properties/listing-status";
import {
  agentMlsBatchSearchPath,
  agentMlsPrefixSearchPath,
  buildAgentPropertiesFeedQuery,
  buildAgentPropertiesSearchQuery,
} from "@/lib/agent/properties/query-string";
import {
  listingsForAgentQuery,
  missingMlsNumbers,
  parseAgentPropertyQuery,
  propertiesBrowsePhase,
  SHORT_SEARCH_HINT,
} from "@/lib/agent/properties/search-query";
import {
  AGENT_PROPERTY_TYPE_OPTIONS,
  DEFAULT_AGENT_PROPERTY_FILTERS,
  MAX_AGENT_SHORTLIST_SIZE,
  type AgentListingCard,
  type AgentPropertySearchFilters,
} from "@/lib/agent/properties/types";

const SORT_OPTIONS = [
  { key: "newest", label: "Newest" },
  { key: "price_asc", label: "Price ↑" },
  { key: "price_desc", label: "Price ↓" },
] as const;

export function AgentPropertiesExperience() {
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [filters, setFilters] = useState<AgentPropertySearchFilters>(
    DEFAULT_AGENT_PROPERTY_FILTERS,
  );
  const [draftFilters, setDraftFilters] = useState<AgentPropertySearchFilters>(
    DEFAULT_AGENT_PROPERTY_FILTERS,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [resultsView, setResultsView] = useState<"cards" | "map">("cards");
  const [browseMode, setBrowseMode] = useState<"search" | "shortlist">("search");
  const [listings, setListings] = useState<AgentListingCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [savedMls, setSavedMls] = useState<Set<string>>(new Set());
  const [pendingMls, setPendingMls] = useState<string | null>(null);
  const [missingMls, setMissingMls] = useState<string[]>([]);
  const [detailListing, setDetailListing] = useState<AgentListingCard | null>(
    null,
  );
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [plannerMls, setPlannerMls] = useState<string[] | null>(null);
  const fetchGenRef = useRef(0);
  const resultsScrollRef = useRef<HTMLDivElement | null>(null);

  const loadSaved = useCallback(async () => {
    const res = await fetch("/api/agent/properties/saved");
    const json = (await res.json()) as {
      ok?: boolean;
      data?: { mlsNumbers?: string[] };
    };
    if (res.ok && json.ok) {
      setSavedMls(new Set(json.data?.mlsNumbers ?? []));
    }
  }, []);

  const runSearch = useCallback(
    async (opts?: { q?: string; f?: AgentPropertySearchFilters }) => {
      const gen = ++fetchGenRef.current;
      const q = opts?.q ?? submittedQuery;
      const f = opts?.f ?? filters;
      setLoading(true);
      setError(null);
      try {
        const phase = propertiesBrowsePhase(q);
        if (phase === "short") {
          setListings([]);
          setMissingMls([]);
          return;
        }
        const parsedQuery = parseAgentPropertyQuery(q);
        const usingFeed = phase === "feed";
        const endpoint = usingFeed
          ? buildAgentPropertiesFeedQuery(f)
          : parsedQuery.kind === "mls"
            ? agentMlsBatchSearchPath(parsedQuery.mlsNumbers)
            : parsedQuery.kind === "mls-prefix"
              ? agentMlsPrefixSearchPath(parsedQuery.prefix)
              : buildAgentPropertiesSearchQuery({ q, filters: f });
        const res = await fetch(endpoint);
        const json = (await res.json()) as {
          ok?: boolean;
          data?: { listings?: AgentListingCard[]; notFound?: string[] };
          error?: string;
        };
        if (gen !== fetchGenRef.current) return;
        if (!res.ok || !json.ok) {
          setError(json.error || "Could not search properties");
          setListings([]);
          setMissingMls([]);
          return;
        }
        const cards = usingFeed
          ? (json.data?.listings ?? [])
          : listingsForAgentQuery(parsedQuery, json.data?.listings ?? []);
        setListings(cards);
        setMissingMls(
          usingFeed
            ? []
            : [
                ...missingMlsNumbers(parsedQuery, cards),
                ...(json.data?.notFound ?? []),
              ].filter((value, index, all) => all.indexOf(value) === index),
        );
      } catch (err: unknown) {
        if (gen !== fetchGenRef.current) return;
        setError(
          err instanceof Error ? err.message : "Could not search properties",
        );
      } finally {
        if (gen === fetchGenRef.current) setLoading(false);
      }
    },
    [filters, submittedQuery],
  );

  const loadShortlist = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/agent/properties/saved?enrich=cards");
      const json = (await res.json()) as {
        ok?: boolean;
        data?: { listings?: AgentListingCard[] };
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error || "Could not load shortlist");
        setListings([]);
        return;
      }
      setListings(json.data?.listings ?? []);
      setMissingMls([]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not load shortlist");
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshShortlistState = useCallback(async () => {
    await loadSaved();
    if (browseMode === "shortlist") {
      await loadShortlist();
    }
  }, [browseMode, loadSaved, loadShortlist]);

  useEffect(() => {
    void loadSaved();
  }, [loadSaved]);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshShortlistState();
      }
    };
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [refreshShortlistState]);

  useEffect(() => {
    if (browseMode === "shortlist") {
      void loadShortlist();
      return;
    }
    const phase = propertiesBrowsePhase(query);
    setSelected(new Set());
    setStatusMsg(null);
    if (phase === "short") {
      fetchGenRef.current += 1;
      setSubmittedQuery("");
      setListings([]);
      setMissingMls([]);
      setLoading(false);
      setError(null);
      return;
    }
    const trimmed = query.trim();
    const timer = setTimeout(() => {
      setSubmittedQuery(trimmed);
      void runSearch({ q: trimmed });
    }, phase === "feed" ? 0 : 350);
    return () => clearTimeout(timer);
  }, [browseMode, query, filters, runSearch, loadShortlist]);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (filters.minPrice.trim()) n++;
    if (filters.maxPrice.trim()) n++;
    if (filters.minBeds.trim()) n++;
    if (filters.minBaths.trim()) n++;
    if (filters.openHouseOnly) n++;
    if (filters.propertyTypes.length > 0) n++;
    if (filters.sort !== "newest") n++;
    return n;
  }, [filters]);

  const toggleMls = useCallback((mls: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(mls)) next.delete(mls);
      else {
        if (next.size >= MAX_AGENT_SHORTLIST_SIZE) return prev;
        next.add(mls);
      }
      return next;
    });
  }, []);

  const toggleShortlist = useCallback(
    async (mls: string) => {
      const currentlySaved = savedMls.has(mls);
      setPendingMls(mls);
      setSavedMls((prev) => {
        const next = new Set(prev);
        if (currentlySaved) next.delete(mls);
        else next.add(mls);
        return next;
      });
      try {
        const res = await fetch(
          `/api/agent/properties/${encodeURIComponent(mls)}/saved`,
          { method: currentlySaved ? "DELETE" : "POST" },
        );
        if (!res.ok) {
          setSavedMls((prev) => {
            const next = new Set(prev);
            if (currentlySaved) next.add(mls);
            else next.delete(mls);
            return next;
          });
        } else if (browseMode === "shortlist" && currentlySaved) {
          setListings((prev) => prev.filter((item) => item.mlsNumber !== mls));
        }
      } finally {
        setPendingMls(null);
      }
    },
    [browseMode, savedMls],
  );

  async function emailShortlist(lead: AgentLeadPickerRow, note: string) {
    setEmailBusy(true);
    setEmailError(null);
    try {
      const res = await fetch("/api/agent/shortlist-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead.id,
          mlsNumbers: [...selected],
          note: note.trim() || undefined,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setEmailError(json.error || "Could not email shortlist");
        return;
      }
      setSelected(new Set());
      setEmailOpen(false);
      setStatusMsg("Shortlist emailed to the lead.");
    } finally {
      setEmailBusy(false);
    }
  }

  return (
    <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col bg-mist">
      <div className="shrink-0 space-y-3 border-b border-line bg-surface px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h1 className="mr-auto text-base font-semibold text-ink">Properties</h1>
          <button
            type="button"
            onClick={() => setBrowseMode("search")}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              browseMode === "search"
                ? "bg-teal-700 text-white"
                : "border border-line text-ink/70"
            }`}
          >
            Search
          </button>
          <button
            type="button"
            onClick={() => setBrowseMode("shortlist")}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              browseMode === "shortlist"
                ? "bg-teal-700 text-white"
                : "border border-line text-ink/70"
            }`}
          >
            Shortlist
          </button>
        </div>
        {browseMode === "search" ? (
          <>
            <div className="flex min-w-0 flex-wrap gap-2">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="City, address, or MLS numbers"
                className="min-w-0 flex-1 rounded-xl border border-line bg-mist px-3 py-2 text-sm text-ink outline-none focus:border-teal-700"
              />
              <button
                type="button"
                onClick={() => {
                  setSubmittedQuery(query.trim());
                  void runSearch({ q: query.trim() });
                }}
                className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
              >
                Search
              </button>
            </div>
            <div className="flex min-w-0 flex-wrap gap-2">
              {(["SALE", "LEASE"] as const).map((transactionType) => (
                <button
                  key={transactionType}
                  type="button"
                  onClick={() =>
                    setFilters((current) => ({
                      ...current,
                      transactionType,
                      listingStatus: statusForTransaction(
                        transactionType,
                        current.listingStatus,
                      ),
                    }))
                  }
                  className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                    filters.transactionType === transactionType
                      ? "bg-teal-700 text-white"
                      : "border border-line text-ink/70"
                  }`}
                >
                  {transactionType === "SALE" ? "For Sale" : "For Rent"}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setDraftFilters(filters);
                  setFiltersOpen(true);
                }}
                className="rounded-full border border-line px-3 py-1.5 text-xs font-medium text-ink/70"
              >
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </button>
            </div>
            <div className="flex min-w-0 flex-wrap gap-2">
              {AGENT_STATUS_TAGS.map((tag) => {
                const enabled = statusTagEnabled(filters.transactionType, tag);
                const selectedTag = statusTagSelected(
                  filters.transactionType,
                  filters.listingStatus,
                  tag,
                );
                return (
                  <button
                    key={tag.key}
                    type="button"
                    disabled={!enabled}
                    onClick={() => {
                      if (!enabled) return;
                      setFilters((current) => ({
                        ...current,
                        transactionType: tag.transactionType,
                        listingStatus: tag.listingStatus,
                      }));
                    }}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                      selectedTag
                        ? "bg-teal-700 text-white"
                        : "border border-line text-ink/70"
                    } disabled:opacity-40`}
                  >
                    {tag.label}
                  </button>
                );
              })}
            </div>
          </>
        ) : null}
        <div className="flex min-w-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setResultsView("cards")}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              resultsView === "cards"
                ? "bg-teal-700 text-white"
                : "border border-line text-ink/70"
            }`}
          >
            Cards
          </button>
          <button
            type="button"
            onClick={() => setResultsView("map")}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              resultsView === "map"
                ? "bg-teal-700 text-white"
                : "border border-line text-ink/70"
            }`}
          >
            Map
          </button>
        </div>
      </div>

      {statusMsg ? (
        <p className="border-b border-line bg-teal-700/10 px-4 py-2 text-sm text-teal-900">
          {statusMsg}
        </p>
      ) : null}
      {missingMls.length > 0 ? (
        <p className="border-b border-line bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Not found: {missingMls.join(", ")}
        </p>
      ) : null}

      <div
        ref={resultsScrollRef}
        className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4"
      >
        {loading ? (
          <p className="py-16 text-center text-sm text-ink/50">
            Searching listings…
          </p>
        ) : error ? (
          <div className="py-16 text-center">
            <p className="text-sm text-red-700">{error}</p>
            <button
              type="button"
              onClick={() =>
                browseMode === "shortlist"
                  ? void loadShortlist()
                  : void runSearch()
              }
              className="mt-3 text-sm font-medium text-teal-800"
            >
              Try again
            </button>
          </div>
        ) : browseMode === "search" && propertiesBrowsePhase(query) === "short" ? (
          <p className="py-16 text-center text-sm text-ink/50">
            {SHORT_SEARCH_HINT}
          </p>
        ) : listings.length === 0 ? (
          <p className="py-16 text-center text-sm text-ink/50">
            {browseMode === "shortlist"
              ? "No shortlisted properties yet."
              : propertiesBrowsePhase(query) === "feed"
                ? "No listings in your service areas."
                : "No property found"}
          </p>
        ) : resultsView === "map" ? (
          <div className="h-full min-h-[28rem] min-w-0 rounded-2xl border border-line">
            <AgentPropertiesMap
              listings={listings}
              onOpen={(mls) => {
                const match = listings.find((item) => item.mlsNumber === mls);
                if (match) setDetailListing(match);
              }}
            />
          </div>
        ) : (
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {listings.map((listing) => (
              <AgentPropertyCard
                key={listing.mlsNumber}
                listing={listing}
                selected={selected.has(listing.mlsNumber)}
                saved={savedMls.has(listing.mlsNumber)}
                pending={pendingMls === listing.mlsNumber}
                onOpen={setDetailListing}
                onToggleSelect={toggleMls}
                onToggleShortlist={(mls) => void toggleShortlist(mls)}
              />
            ))}
          </div>
        )}
      </div>

      {selected.size > 0 ? (
        <div className="shrink-0 border-t border-line bg-surface px-4 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <p className="mr-auto text-sm font-medium text-ink">
              {selected.size} selected
            </p>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="text-sm text-ink/55"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setEmailOpen(true)}
              className="rounded-xl bg-teal-700 px-3 py-2 text-sm font-semibold text-white"
            >
              Email to lead
            </button>
            <button
              type="button"
              onClick={() => setPlannerMls([...selected])}
              className="rounded-xl border border-line px-3 py-2 text-sm font-medium text-ink"
            >
              Plan viewings
            </button>
          </div>
        </div>
      ) : null}

      {filtersOpen ? (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/40 p-4 sm:items-center">
          <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Filters</h2>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="text-sm text-ink/55"
              >
                Close
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-xs font-medium text-ink/55">Sort</p>
                <div className="flex flex-wrap gap-2">
                  {SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() =>
                        setDraftFilters((current) => ({
                          ...current,
                          sort: opt.key,
                        }))
                      }
                      className={`rounded-full px-3 py-1.5 text-xs ${
                        draftFilters.sort === opt.key
                          ? "bg-teal-700 text-white"
                          : "border border-line"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={draftFilters.minPrice}
                  onChange={(event) =>
                    setDraftFilters((current) => ({
                      ...current,
                      minPrice: event.target.value.replace(/\D/g, ""),
                    }))
                  }
                  placeholder="Min price"
                  className="rounded-xl border border-line px-3 py-2 text-sm"
                />
                <input
                  value={draftFilters.maxPrice}
                  onChange={(event) =>
                    setDraftFilters((current) => ({
                      ...current,
                      maxPrice: event.target.value.replace(/\D/g, ""),
                    }))
                  }
                  placeholder="Max price"
                  className="rounded-xl border border-line px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={draftFilters.minBeds}
                  onChange={(event) =>
                    setDraftFilters((current) => ({
                      ...current,
                      minBeds: event.target.value.replace(/\D/g, ""),
                    }))
                  }
                  placeholder="Min beds"
                  className="rounded-xl border border-line px-3 py-2 text-sm"
                />
                <input
                  value={draftFilters.minBaths}
                  onChange={(event) =>
                    setDraftFilters((current) => ({
                      ...current,
                      minBaths: event.target.value.replace(/\D/g, ""),
                    }))
                  }
                  placeholder="Min baths"
                  className="rounded-xl border border-line px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={draftFilters.openHouseOnly}
                  onChange={(event) =>
                    setDraftFilters((current) => ({
                      ...current,
                      openHouseOnly: event.target.checked,
                    }))
                  }
                />
                Open houses only
              </label>
              <div className="flex flex-wrap gap-2">
                {AGENT_PROPERTY_TYPE_OPTIONS.map((opt) => {
                  const on = draftFilters.propertyTypes.includes(opt.key);
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() =>
                        setDraftFilters((current) => ({
                          ...current,
                          propertyTypes: on
                            ? current.propertyTypes.filter(
                                (item) => item !== opt.key,
                              )
                            : [...current.propertyTypes, opt.key],
                        }))
                      }
                      className={`rounded-full px-3 py-1.5 text-xs ${
                        on ? "bg-teal-700 text-white" : "border border-line"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setDraftFilters(DEFAULT_AGENT_PROPERTY_FILTERS)}
                className="flex-1 rounded-xl border border-line px-3 py-2 text-sm"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  setFilters(draftFilters);
                  setFiltersOpen(false);
                }}
                className="flex-1 rounded-xl bg-teal-700 px-3 py-2 text-sm font-semibold text-white"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {detailListing ? (
        <AgentPropertyDetailModal
          listing={detailListing}
          saved={savedMls.has(detailListing.mlsNumber)}
          pending={pendingMls === detailListing.mlsNumber}
          onClose={() => setDetailListing(null)}
          onToggleShortlist={(mls) => void toggleShortlist(mls)}
          onAddToViewing={(mls) => {
            setDetailListing(null);
            setPlannerMls([mls]);
          }}
        />
      ) : null}

      {emailOpen ? (
        <AgentLeadPicker
          title="Email shortlist"
          requireEmail
          confirmLabel="Send shortlist"
          busy={emailBusy}
          error={emailError}
          onClose={() => setEmailOpen(false)}
          onConfirm={(lead, note) => void emailShortlist(lead, note)}
        />
      ) : null}

      {plannerMls ? (
        <AgentViewingPlanner
          mlsNumbers={plannerMls}
          onClose={() => setPlannerMls(null)}
        />
      ) : null}
    </div>
  );
}
