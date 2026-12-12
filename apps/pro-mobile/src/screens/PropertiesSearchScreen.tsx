/**
 * Stage 5.3 — Native Properties Search + shortlist email.
 *
 * Web authority: /agent/search (SearchExperience cards list) +
 * EngagementMatchboard multi-select + shortlist email.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { ShortlistEmailSheet } from "../components/ShortlistEmailSheet";
import { PropertyDetailModal } from "../components/PropertyDetailModal";
import {
  acceptSearchResponse,
  listingsForQuery,
  missingMlsNumbers,
  mlsBatchSearchPath,
  mlsPrefixSearchPath,
  parseViewingPropertyQuery,
  propertiesBrowsePhase,
  SHORT_SEARCH_HINT,
} from "../lib/viewing-search";
import {
  LISTING_IMAGE_LIMIT,
  PropertyListingCard,
} from "../components/PropertyListingCard";
import { mobileApiClient } from "../api/client";
import { PropertyResultsMap } from "../components/PropertyResultsMap";
import { usePropertySavedListings } from "../hooks/usePropertySavedListings";
import {
  buildPropertiesFeedQuery,
  buildPropertiesSearchQuery,
  unwrapPropertiesSearch,
} from "../lib/property-response";
import { propertySearchCache } from "../lib/lead-tab-cache";
import {
  STATUS_TAGS,
  statusForTransaction,
  statusTagEnabled,
  statusTagSelected,
} from "../lib/listing-status-compat";
import { useAuth } from "../state/AuthContext";
import {
  DEFAULT_PROPERTY_FILTERS,
  MAX_SHORTLIST_SIZE,
  PROPERTY_TYPE_OPTIONS,
  type MobileListingCard,
  type PropertySearchFilters,
} from "../types/property";

type PropertiesSearchScreenProps = {
  onBack: () => void;
  onPlanViewings?: (mlsNumbers: string[]) => void;
  onOpenWebTools?: () => void;
  reloadToken?: number;
};

const SORT_OPTIONS = [
  { key: "newest", label: "Newest" },
  { key: "price_asc", label: "Price ↑" },
  { key: "price_desc", label: "Price ↓" },
] as const;

export { LISTING_IMAGE_LIMIT };

function filtersQueryKey(
  q: string,
  filters: PropertySearchFilters,
  areaKey: string,
): string {
  return JSON.stringify({ q: q.trim(), areas: areaKey, ...filters });
}

export function PropertiesSearchScreen({
  onBack,
  onPlanViewings,
  onOpenWebTools,
  reloadToken = 0,
}: PropertiesSearchScreenProps) {
  const { activeWorkspace } = useAuth();
  const workspaceId = activeWorkspace?.id;
  const cacheKey = workspaceId ? `${workspaceId}:properties` : "";

  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [filters, setFilters] = useState<PropertySearchFilters>(
    DEFAULT_PROPERTY_FILTERS,
  );
  const [draftFilters, setDraftFilters] =
    useState<PropertySearchFilters>(DEFAULT_PROPERTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [resultsView, setResultsView] = useState<"cards" | "map">("cards");

  const [areaKey, setAreaKey] = useState("");
  const [listings, setListings] = useState<MobileListingCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [emailOpen, setEmailOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [detailListing, setDetailListing] = useState<MobileListingCard | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [missingMls, setMissingMls] = useState<string[]>([]);

  const {
    isSaved,
    toggleSaved,
    pendingMls,
    setSavedLocal,
  } = usePropertySavedListings(workspaceId);

  const fetchGenRef = useRef(0);

  const persistCache = useCallback(
    (items: MobileListingCard[], key: string) => {
      if (!cacheKey) return;
      propertySearchCache.set(cacheKey, {
        listings: items,
        queryKey: key,
        timestamp: Date.now(),
      });
    },
    [cacheKey],
  );

  const runSearch = useCallback(
    async (opts?: { background?: boolean; q?: string; f?: PropertySearchFilters }) => {
      const gen = ++fetchGenRef.current;
      const q = opts?.q ?? submittedQuery;
      const f = opts?.f ?? filters;
      const key = filtersQueryKey(q, f, areaKey);

      if (!opts?.background) {
        setListings([]);
        setMissingMls([]);
        setLoading(true);
      } else setRefreshing(true);
      setError(null);

      try {
      const phase = propertiesBrowsePhase(q);
      if (phase === "short") {
        setListings([]);
        setMissingMls([]);
        setLoading(false);
        return;
      }
      const parsedQuery = parseViewingPropertyQuery(q);
      const usingFeed = phase === "feed";
      const endpoint = usingFeed
        ? buildPropertiesFeedQuery({ filters: f })
        : parsedQuery.kind === "mls"
          ? mlsBatchSearchPath(parsedQuery.mlsNumbers)
          : parsedQuery.kind === "mls-prefix"
            ? mlsPrefixSearchPath(parsedQuery.prefix)
            : buildPropertiesSearchQuery({ q, filters: f });
      const res = await mobileApiClient.get<unknown>(endpoint);
      if (!acceptSearchResponse(gen, fetchGenRef.current)) return;
      if (!res.ok) {
        setError(res.message || "Could not search properties");
        setListings([]);
        setMissingMls([]);
        return;
      }
      const parsed = unwrapPropertiesSearch(res.data);
      const cards = usingFeed
        ? parsed.listings
        : listingsForQuery(parsedQuery, parsed.listings);
      setListings(cards);
      setMissingMls(usingFeed ? [] : missingMlsNumbers(parsedQuery, cards));
      persistCache(cards, key);
      } catch (err: unknown) {
        if (!acceptSearchResponse(gen, fetchGenRef.current)) return;
        setError(err instanceof Error ? err.message : "Could not search properties");
      } finally {
        if (acceptSearchResponse(gen, fetchGenRef.current)) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [submittedQuery, filters, persistCache, areaKey],
  );

  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;
    void mobileApiClient.get<unknown>("/profile/service-areas").then((res) => {
      if (cancelled || !res.ok || !res.data || typeof res.data !== "object") return;
      const envelope = res.data as { data?: { serviceAreas?: unknown }; serviceAreas?: unknown };
      const raw = envelope.data?.serviceAreas ?? envelope.serviceAreas;
      const labels = Array.isArray(raw)
        ? raw.filter((area): area is string => typeof area === "string")
        : [];
      setAreaKey(labels.join("|"));
    });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, reloadToken]);

  useEffect(() => {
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
  }, [workspaceId, query, filters, runSearch, reloadToken, areaKey]);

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
      if (next.has(mls)) {
        next.delete(mls);
      } else {
        if (next.size >= MAX_SHORTLIST_SIZE) return prev;
        next.add(mls);
      }
      return next;
    });
  }, []);

  const openDetail = useCallback((listing: MobileListingCard) => {
    setDetailListing(listing);
    setDetailOpen(true);
  }, []);

  const closeDetail = useCallback(() => {
    setDetailOpen(false);
  }, []);

  useEffect(() => {
    if (detailOpen) return;
    const timer = setTimeout(() => setDetailListing(null), 450);
    return () => clearTimeout(timer);
  }, [detailOpen]);

  const handleToggleShortlist = useCallback(
    (mls: string) => {
      void toggleSaved(mls);
    },
    [toggleSaved],
  );

  const handleSavedChange = useCallback(
    (mls: string, saved: boolean) => {
      setSavedLocal(mls, saved);
    },
    [setSavedLocal],
  );

  const renderListing = useCallback(
    ({ item, index }: { item: MobileListingCard; index: number }) => (
      <PropertyListingCard
        listing={item}
        isSelected={selected.has(item.mlsNumber)}
        showImage={index < LISTING_IMAGE_LIMIT}
        isSaved={isSaved(item.mlsNumber)}
        shortlistPending={pendingMls === item.mlsNumber}
        onOpen={openDetail}
        onToggleSelect={toggleMls}
        onToggleShortlist={handleToggleShortlist}
      />
    ),
    [selected, openDetail, toggleMls, handleToggleShortlist, isSaved, pendingMls],
  );

  const keyExtractor = useCallback(
    (item: MobileListingCard) => item.mlsNumber,
    [],
  );

  const listEmpty = useMemo(() => {
    if (loading) {
      return (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#0F766E" size="large" />
          <Text style={styles.centerText}>Searching listings…</Text>
        </View>
      );
    }
    if (error) {
      return (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => void runSearch()}>
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    if (propertiesBrowsePhase(query) === "short") {
      return (
        <View style={styles.centerBox}>
          <Text style={styles.centerText}>{SHORT_SEARCH_HINT}</Text>
        </View>
      );
    }
    if (propertiesBrowsePhase(query) === "feed") {
      return (
        <View style={styles.centerBox}>
          <Text style={styles.centerText}>No listings in your service areas.</Text>
        </View>
      );
    }
    return (
      <View style={styles.centerBox}>
        <Text style={styles.centerText}>No property found</Text>
      </View>
    );
  }, [loading, error, runSearch, query]);

  const handleSubmitSearch = () => {
    setSubmittedQuery(query.trim());
  };

  const applyFilters = () => {
    setFilters(draftFilters);
    setFiltersOpen(false);
  };

  const handleEmailSuccess = () => {
    setSelected(new Set());
    setEmailOpen(false);
  };

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} activeOpacity={0.75}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.topTitle} numberOfLines={1}>
          Properties
        </Text>
        <View style={styles.topSpacer} />
      </View>

      <View style={styles.controls}>
        <View style={styles.searchRow}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="City, address, or MLS numbers"
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
            returnKeyType="search"
            onSubmitEditing={handleSubmitSearch}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TouchableOpacity
            style={styles.searchBtn}
            onPress={handleSubmitSearch}
            activeOpacity={0.85}
          >
            <Text style={styles.searchBtnText}>Search</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.chipRow}>
          <TouchableOpacity
            style={[
              styles.chip,
              filters.transactionType === "SALE" && styles.chipActive,
            ]}
            onPress={() =>
              setFilters((f) => ({
                ...f,
                transactionType: "SALE",
                listingStatus: statusForTransaction("SALE", f.listingStatus),
              }))
            }
          >
            <Text
              style={[
                styles.chipText,
                filters.transactionType === "SALE" && styles.chipTextActive,
              ]}
            >
              For Sale
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.chip,
              filters.transactionType === "LEASE" && styles.chipActive,
            ]}
            onPress={() =>
              setFilters((f) => ({
                ...f,
                transactionType: "LEASE",
                listingStatus: statusForTransaction("LEASE", f.listingStatus),
              }))
            }
          >
            <Text
              style={[
                styles.chipText,
                filters.transactionType === "LEASE" && styles.chipTextActive,
              ]}
            >
              For Rent
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.chip, styles.filterChip]}
            onPress={() => {
              setDraftFilters(filters);
              setFiltersOpen(true);
            }}
          >
            <Text style={styles.chipText}>
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
            </Text>
          </TouchableOpacity>
        </View>
        <View style={styles.chipRow}>
          {STATUS_TAGS.map((tag) => {
            const enabled = statusTagEnabled(filters.transactionType, tag);
            const selected = statusTagSelected(
              filters.transactionType,
              filters.listingStatus,
              tag,
            );
            return (
              <TouchableOpacity
                key={tag.key}
                style={[
                  styles.chip,
                  selected && styles.chipActive,
                  !enabled && styles.chipDisabled,
                ]}
                disabled={!enabled}
                accessibilityRole="button"
                accessibilityState={{ disabled: !enabled, selected }}
                accessibilityLabel={tag.label}
                onPress={() => {
                  if (!enabled) return;
                  setFilters((current) => ({
                    ...current,
                    transactionType: tag.transactionType,
                    listingStatus: tag.listingStatus,
                  }));
                }}
              >
                <Text
                  style={[
                    styles.chipText,
                    selected && styles.chipTextActive,
                    !enabled && styles.chipTextDisabled,
                  ]}
                >
                  {tag.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {statusMsg ? (
        <View style={styles.statusBanner}>
          <Text style={styles.statusText}>{statusMsg}</Text>
        </View>
      ) : null}

      {missingMls.length > 0 ? (
        <View style={styles.statusBanner}>
          <Text style={styles.statusText}>Not found: {missingMls.join(", ")}</Text>
        </View>
      ) : null}

      <View style={styles.chipRow}>
        <TouchableOpacity
          style={[styles.chip, resultsView === "cards" && styles.chipActive]}
          onPress={() => setResultsView("cards")}
        >
          <Text style={[styles.chipText, resultsView === "cards" && styles.chipTextActive]}>Cards</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.chip, resultsView === "map" && styles.chipActive]}
          onPress={() => setResultsView("map")}
        >
          <Text style={[styles.chipText, resultsView === "map" && styles.chipTextActive]}>Map</Text>
        </TouchableOpacity>
        {onOpenWebTools ? (
          <TouchableOpacity style={styles.chip} onPress={onOpenWebTools}>
            <Text style={styles.chipText}>Draw-area search</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {resultsView === "map" ? (
        <PropertyResultsMap
          listings={listings}
          onOpen={(mls) => {
            const match = listings.find((listing) => listing.mlsNumber === mls);
            if (match) openDetail(match);
          }}
        />
      ) : (
      <FlatList
        style={styles.list}
        data={listings}
        keyExtractor={keyExtractor}
        renderItem={renderListing}
        extraData={selected}
        contentContainerStyle={[
          styles.listContent,
          selected.size > 0 && styles.listContentWithBar,
          listings.length === 0 && styles.listContentEmpty,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void runSearch({ background: true })}
            tintColor="#0F766E"
          />
        }
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={listEmpty}
        removeClippedSubviews
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={9}
        showsVerticalScrollIndicator={false}
      />
      )}

      {selected.size > 0 ? (
        <View style={styles.selectionBar}>
          <View style={styles.selectionTop}>
            <Text style={styles.selectionCount}>{selected.size} selected</Text>
            <TouchableOpacity onPress={() => setSelected(new Set())}>
              <Text style={styles.clearText}>Clear</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            style={styles.emailBtn}
            onPress={() => setEmailOpen(true)}
            activeOpacity={0.85}
          >
            <Text style={styles.emailBtnText}>Email to lead</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {filtersOpen ? (
      <Modal
        visible
        animationType="slide"
        transparent
        onRequestClose={() => setFiltersOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Filters</Text>
              <TouchableOpacity onPress={() => setFiltersOpen(false)}>
                <Text style={styles.modalClose}>Close</Text>
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.modalBody}>
              <Text style={styles.fieldLabel}>Sort</Text>
              <View style={styles.chipRow}>
                {SORT_OPTIONS.map((opt) => (
                  <TouchableOpacity
                    key={opt.key}
                    style={[
                      styles.chip,
                      draftFilters.sort === opt.key && styles.chipActive,
                    ]}
                    onPress={() =>
                      setDraftFilters((f) => ({ ...f, sort: opt.key }))
                    }
                  >
                    <Text
                      style={[
                        styles.chipText,
                        draftFilters.sort === opt.key && styles.chipTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Price min / max</Text>
              <View style={styles.row2}>
                <TextInput
                  value={draftFilters.minPrice}
                  onChangeText={(v) =>
                    setDraftFilters((f) => ({ ...f, minPrice: v.replace(/\D/g, "") }))
                  }
                  placeholder="Min"
                  keyboardType="numeric"
                  style={styles.fieldInput}
                />
                <TextInput
                  value={draftFilters.maxPrice}
                  onChangeText={(v) =>
                    setDraftFilters((f) => ({ ...f, maxPrice: v.replace(/\D/g, "") }))
                  }
                  placeholder="Max"
                  keyboardType="numeric"
                  style={styles.fieldInput}
                />
              </View>

              <Text style={styles.fieldLabel}>Beds / baths (min)</Text>
              <View style={styles.row2}>
                <TextInput
                  value={draftFilters.minBeds}
                  onChangeText={(v) =>
                    setDraftFilters((f) => ({ ...f, minBeds: v.replace(/\D/g, "") }))
                  }
                  placeholder="Beds"
                  keyboardType="numeric"
                  style={styles.fieldInput}
                />
                <TextInput
                  value={draftFilters.minBaths}
                  onChangeText={(v) =>
                    setDraftFilters((f) => ({ ...f, minBaths: v.replace(/\D/g, "") }))
                  }
                  placeholder="Baths"
                  keyboardType="numeric"
                  style={styles.fieldInput}
                />
              </View>

              <TouchableOpacity
                style={[
                  styles.chip,
                  draftFilters.openHouseOnly && styles.chipActive,
                  styles.openHouseChip,
                ]}
                onPress={() =>
                  setDraftFilters((f) => ({
                    ...f,
                    openHouseOnly: !f.openHouseOnly,
                  }))
                }
              >
                <Text
                  style={[
                    styles.chipText,
                    draftFilters.openHouseOnly && styles.chipTextActive,
                  ]}
                >
                  Open house only
                </Text>
              </TouchableOpacity>

              <Text style={styles.fieldLabel}>Property types</Text>
              <View style={styles.chipRow}>
                {PROPERTY_TYPE_OPTIONS.map((opt) => {
                  const on = draftFilters.propertyTypes.includes(opt.key);
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[styles.chip, on && styles.chipActive]}
                      onPress={() =>
                        setDraftFilters((f) => ({
                          ...f,
                          propertyTypes: on
                            ? f.propertyTypes.filter((t) => t !== opt.key)
                            : [...f.propertyTypes, opt.key],
                        }))
                      }
                    >
                      <Text style={[styles.chipText, on && styles.chipTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TouchableOpacity style={styles.applyBtn} onPress={applyFilters}>
                <Text style={styles.applyBtnText}>Apply filters</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
      ) : null}

      <ShortlistEmailSheet
        visible={emailOpen}
        mlsNumbers={[...selected]}
        onClose={() => setEmailOpen(false)}
        onSuccess={(result) => {
          setStatusMsg(
            `Emailed ${result.count} homes. Share link copied to success message in sheet.`,
          );
          handleEmailSuccess();
        }}
      />

      <PropertyDetailModal
        visible={detailOpen}
        preview={detailListing}
        workspaceId={workspaceId}
        saved={detailListing ? isSaved(detailListing.mlsNumber) : false}
        savedPending={
          detailListing != null && pendingMls === detailListing.mlsNumber
        }
        onClose={closeDetail}
        onToggleShortlist={handleToggleShortlist}
        onSavedChange={handleSavedChange}
        onAddToViewing={
          onPlanViewings
            ? (mls) => {
                closeDetail();
                onPlanViewings([mls]);
              }
            : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#F4F7F5",
    position: "relative",
    overflow: "hidden",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  backText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0F766E",
    width: 72,
  },
  topTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 15,
    fontWeight: "700",
    color: "#1E2A38",
  },
  topSpacer: {
    width: 72,
  },
  controls: {
    padding: 12,
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  searchRow: {
    flexDirection: "row",
    gap: 8,
  },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#D8DEE6",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#1E2A38",
    backgroundColor: "#FFFFFF",
  },
  searchBtn: {
    backgroundColor: "#0F766E",
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  searchBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#FFFFFF",
  },
  chipActive: {
    borderColor: "#2B6CB0",
    backgroundColor: "#EFF6FF",
  },
  chipText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
  },
  chipTextActive: {
    color: "#1E40AF",
  },
  chipDisabled: {
    opacity: 0.45,
  },
  chipTextDisabled: {
    color: "#94A3B8",
  },
  filterChip: {
    marginLeft: 4,
  },
  statusBanner: {
    backgroundColor: "#ECFDF5",
    borderBottomWidth: 1,
    borderBottomColor: "#A7F3D0",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  statusText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#047857",
  },
  list: {
    flex: 1,
  },
  listContent: {
    padding: 12,
    gap: 10,
    paddingBottom: 24,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  listContentWithBar: {
    paddingBottom: 120,
  },
  centerBox: {
    paddingVertical: 40,
    alignItems: "center",
    gap: 10,
  },
  centerText: {
    fontSize: 14,
    color: "#64748B",
  },
  errorBox: {
    padding: 16,
    borderRadius: 12,
    backgroundColor: "#FFF1F2",
    borderWidth: 1,
    borderColor: "#FECDD3",
    gap: 8,
  },
  errorText: {
    fontSize: 13,
    color: "#BE123C",
    fontWeight: "600",
  },
  retryText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#2B6CB0",
  },
  selectionBar: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#93C5FD",
    padding: 12,
    gap: 10,
    shadowColor: "#0F172A",
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  selectionTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  selectionCount: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1E2A38",
  },
  clearText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#64748B",
  },
  emailBtn: {
    backgroundColor: "#2B6CB0",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  emailBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    maxHeight: "85%",
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#1E2A38",
  },
  modalClose: {
    fontSize: 14,
    fontWeight: "700",
    color: "#64748B",
  },
  modalBody: {
    padding: 16,
    gap: 10,
    paddingBottom: 28,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 4,
  },
  row2: {
    flexDirection: "row",
    gap: 8,
  },
  fieldInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#D8DEE6",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#1E2A38",
  },
  openHouseChip: {
    alignSelf: "flex-start",
    marginTop: 4,
  },
  applyBtn: {
    marginTop: 12,
    backgroundColor: "#0F766E",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  applyBtnText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
