"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ArrowLeft, Bath, Bed, Car, History, MapPin, Search, X } from "lucide-react";
import {
  formatListPrice,
  formatListingBedsLabel,
  formatRelativeAge,
  isOnMarketListingStatus,
  listingStatusLabel,
  propertyTypeLabel,
  resolveListingAddedAt,
} from "@/lib/listings/constants";
import {
  looksLikeStreetAddress,
  nearAddressHref,
  placeToAddressSuggestion,
  suggestionsAroundPlace,
} from "@/lib/listings/address-suggest";
import { parseExactAddressQuery } from "@/lib/listings/search-match";
import { isOffMarketPropertySearchEnabled } from "@/lib/property-address/feature-flag";
import {
  decideSearchAddressNavigation,
  dedupeAddressSuggestions,
  fetchPropertyAddressResolve,
  isResidentialAddressSuggestion,
  rememberPreparedPropertyAddress,
} from "@/lib/property-address/search-integration";
import { routeFreeTextInventorySearch } from "@/lib/listings/unified-search-route";
import {
  clearLocalRecentSearches,
  pushLocalRecentSearch,
  readLocalRecentSearches,
  type LocalRecentSearch,
} from "@/lib/listings/recent-searches-local";
import type {
  AutocompleteSuggestion,
  AutocompleteSuggestionGroup,
} from "@/lib/listings/types";
import { persistHomeLocationIfEmpty } from "@/lib/account/persist-home-location";
import {
  getHomeCoordinates,
  NORMAL_LOCATION_MAX_AGE,
  NORMAL_LOCATION_TIMEOUT,
} from "@/lib/mobile/home-geolocation";
import { locationErrorMessage } from "@/lib/mobile/geolocation";
import { registerMobileSearchSheet } from "@/lib/mobile/mobile-search-sheet";
import { pushHref } from "@/lib/listings/navigate-listing";
import { acquireScrollLock } from "@/lib/scroll-lock";
import { Input } from "@/components/ui/input";
import { useClientAccess } from "@/hooks/use-client-access";
import { cn } from "@/lib/utils";

/** Short-lived client cache for Places queries (Claim Address / google source). */
const placesSuggestionCache = new Map<string, AutocompleteSuggestion[]>();

/** Listings always above Google addresses / around-area. */
const GROUP_ORDER: AutocompleteSuggestionGroup[] = [
  "actions",
  "recent",
  "popular",
  "mls",
  "listings",
  "addresses",
  "around",
  "cities",
  "communities",
];

const GROUP_LABELS: Record<AutocompleteSuggestionGroup, string> = {
  actions: "Quick actions",
  recent: "Recent",
  popular: "Popular cities",
  mls: "MLS®",
  listings: "Listings",
  cities: "Cities",
  communities: "Communities",
  addresses: "Addresses",
  around: "Around this address",
};

function groupSuggestions(
  items: AutocompleteSuggestion[],
  order: AutocompleteSuggestionGroup[],
) {
  const map = new Map<AutocompleteSuggestionGroup, AutocompleteSuggestion[]>();
  for (const item of items) {
    const key = item.group ?? (item.type === "place" ? "addresses" : "listings");
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return order
    .filter((g) => (map.get(g)?.length ?? 0) > 0)
    .map((group) => ({
      group,
      label: GROUP_LABELS[group],
      items: map.get(group)!,
    }));
}

function flatFromGroups(
  sections: ReturnType<typeof groupSuggestions>,
  extras: AutocompleteSuggestion[] = [],
) {
  return [...sections.flatMap((s) => s.items), ...extras];
}

function inventoryHitCount(items: AutocompleteSuggestion[]) {
  return items.filter(
    (s) =>
      s.group === "listings" ||
      s.group === "mls" ||
      s.type === "listing" ||
      s.type === "mls",
  ).length;
}

function listingsEmptySuggestion(): AutocompleteSuggestion {
  return {
    type: "action",
    group: "listings",
    action: "listings_empty",
    label: "No matching listings yet",
  };
}

function useIsMobileSearch() {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return isMobile;
}

export function AddressAutocomplete({
  initialQuery = "",
  className,
  inputClassName,
  iconClassName,
  clearClassName,
  listboxClassName,
  menuTone,
  matchShellWidth = false,
  placeholder = "Search active or sold listings by MLS® #, address or neighbourhood",
  minChars = 1,
  transactionType,
  source = "listings",
  onPlaceSelect,
  onPlaceResolved,
  onQueryChange,
  fillOnly = false,
  onSearchSubmit,
  onClear,
  closeWhenHiddenBehindHeader = false,
  portalDesktopSuggestions = false,
  fieldMenu = false,
  fieldMenuExpand = false,
  fieldMenuMaxItems = 5,
  locationScope = "any",
  autoOpenMobileSheet = false,
  onMobileSheetOpenChange,
  mobileSheetZClassName = "z-[200]",
}: {
  initialQuery?: string;
  className?: string;
  inputClassName?: string;
  iconClassName?: string;
  clearClassName?: string;
  /** Extra listbox classes. Later utilities override the default panel chrome. */
  listboxClassName?: string;
  /** Royal Collection address menu. Search menus stay on the default tone. */
  menuTone?: "royal" | "prestige";
  /** Keep the desktop suggestion panel the same width as the search shell. */
  matchShellWidth?: boolean;
  placeholder?: string;
  minChars?: number;
  /** When set, only suggest ACTIVE listings of this transaction type. */
  transactionType?: "SALE" | "LEASE";
  /**
   * `listings` — inventory / MLS search (buy & rent), with Google address assist.
   * `google` — real-world addresses via Places (sell & valuation).
   */
  source?: "listings" | "google";
  onPlaceSelect?: (suggestion: AutocompleteSuggestion) => void;
  /**
   * Soft-select when Google resolves an address (lat/lng ready) without navigating.
   * Used so the parent Search button can run a near-map search.
   */
  onPlaceResolved?: (
    suggestion: AutocompleteSuggestion,
    source?: "auto" | "selected",
  ) => void;
  onQueryChange?: (query: string) => void;
  /** When true, selecting a hint fills the field without navigating. */
  fillOnly?: boolean;
  /** Called when user confirms a free-text search (Enter / Search for). */
  onSearchSubmit?: (query: string) => void;
  /** Called when the field is cleared (X). Parent should drop URL q/city/community. */
  onClear?: () => void;
  /**
   * Close the panel when this field scrolls under the site header
   * (home hero search).
   */
  closeWhenHiddenBehindHeader?: boolean;
  /**
   * Render desktop suggestions in a fixed portal (escape overflow-hidden /
   * scroll ancestors — e.g. Drive Time inside ListingSection).
   */
  portalDesktopSuggestions?: boolean;
  /**
   * Compact address list attached under this field. Used by Drive time so it
   * does not reuse the site-wide search menu.
   */
  fieldMenu?: boolean;
  /**
   * When used with `fieldMenu`, render suggestions in document flow so a parent
   * card (e.g. auth funnel) can grow instead of portaling/overlaying.
   */
  fieldMenuExpand?: boolean;
  /** Cap inline/field-menu rows (default 5). */
  fieldMenuMaxItems?: number;
  /**
   * `cityArea` — only city / community / popular-city rows (Edit Search).
   * `any` — full inventory + address suggestions (default).
   */
  locationScope?: "any" | "cityArea";
  /** Open the mobile full-screen search sheet on mount (listing chrome Search). */
  autoOpenMobileSheet?: boolean;
  /** Fires when the mobile search sheet opens or closes. */
  onMobileSheetOpenChange?: (open: boolean) => void;
  /** Tailwind z-index classes for the mobile search portal (default z-[200]). */
  mobileSheetZClassName?: string;
}) {
  const router = useRouter();
  const isMobile = useIsMobileSearch();
  const access = useClientAccess();
  const sessionToken = useId().replace(/:/g, "");
  const listboxId = useId();
  const royalMenu = menuTone === "royal";
  const prestigeMenu = menuTone === "prestige";
  const [query, setQuery] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [sheetMounted, setSheetMounted] = useState(false);
  const [sheetEntered, setSheetEntered] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestion[]>([]);
  /** From autocomplete API — preferred over client hook for locked row copy. */
  const [apiNeedsEmailVerification, setApiNeedsEmailVerification] = useState<
    boolean | null
  >(null);
  const [recent, setRecent] = useState<LocalRecentSearch[]>([]);
  const [loading, setLoading] = useState(false);
  /** Inactive listing teasers — visitor vs verify-locked stay separate. */
  const restrictedListingLabel =
    (apiNeedsEmailVerification ?? access.needsEmailVerification)
      ? "Email verification required"
      : "Sign in required";
  const [geoError, setGeoError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [resolvedNearHref, setResolvedNearHref] = useState<string | null>(null);
  const [resolvedNearLabel, setResolvedNearLabel] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const sheetInputRef = useRef<HTMLInputElement>(null);
  /** While query matches a just-selected address, do not refetch or reopen. */
  const selectedQueryRef = useRef<string | null>(null);
  /** Last value we emitted via onQueryChange — parent often echoes it as initialQuery. */
  const lastEmittedQueryRef = useRef<string | null>(null);
  const mobileSheetOpenRef = useRef(mobileSheetOpen);
  mobileSheetOpenRef.current = mobileSheetOpen;
  /** True while this sheet owns a synthetic history entry for the browser Back button. */
  const mobileSearchHistoryRef = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;
  const onPlaceResolvedRef = useRef(onPlaceResolved);
  onPlaceResolvedRef.current = onPlaceResolved;
  /** Ignore stale autocomplete responses while the user keeps typing. */
  const listingsFetchGenRef = useRef(0);
  const placesFetchGenRef = useRef(0);
  /** Ignore stale placeId resolution after a newer selection or clear. */
  const chooseGenRef = useRef(0);
  const [panelStyle, setPanelStyle] = useState<CSSProperties | undefined>();

  const mobileSheetWasOpenRef = useRef(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!onMobileSheetOpenChange) return;
    if (mobileSheetOpen) mobileSheetWasOpenRef.current = true;
    // Avoid mount-time `false` closing a parent that just opened search.
    if (!mobileSheetWasOpenRef.current) return;
    onMobileSheetOpenChange(mobileSheetOpen);
  }, [mobileSheetOpen, onMobileSheetOpenChange]);

  useEffect(() => {
    if (!autoOpenMobileSheet || !mounted || !isMobile) return;
    setMobileSheetOpen(true);
  }, [autoOpenMobileSheet, mounted, isMobile]);

  /** Mount/unmount mobile sheet with a slide-in / slide-out transition. */
  useEffect(() => {
    if (!mounted || !isMobile) {
      setSheetMounted(false);
      setSheetEntered(false);
      return;
    }

    if (mobileSheetOpen) {
      setSheetMounted(true);
      const id = window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => setSheetEntered(true));
      });
      return () => window.cancelAnimationFrame(id);
    }

    setSheetEntered(false);
    const timeout = window.setTimeout(() => setSheetMounted(false), 320);
    return () => window.clearTimeout(timeout);
  }, [mobileSheetOpen, isMobile, mounted]);

  /** Expand results wider than the input on desktop for listing rows. */
  useLayoutEffect(() => {
    if (fieldMenu || isMobile) {
      setPanelStyle(undefined);
      return;
    }
    function syncPanel() {
      const box = boxRef.current;
      if (!box) return;
      const shell = box.closest("[data-search-bar]") as HTMLElement | null;
      const portalAnchor = box.closest("[data-portal-anchor]") as HTMLElement | null;
      const boxRect = box.getBoundingClientRect();
      const shellRect = (shell ?? box).getBoundingClientRect();
      const anchorRect = (portalAnchor ?? box).getBoundingClientRect();
      const viewportPad = 16;
      const viewportMax = window.innerWidth - viewportPad * 2;
      const minWidth = Math.min(42 * 16, viewportMax);
      const width = Math.min(
        matchShellWidth
          ? shellRect.width
          : Math.max(shellRect.width, minWidth),
        viewportMax,
      );

      if (portalDesktopSuggestions) {
        let left = shellRect.left;
        let fittedWidth = width;
        if (prestigeMenu) {
          // Stay under the field. Shrinking beats sliding the menu over the filters.
          const available = Math.max(220, window.innerWidth - viewportPad - left);
          fittedWidth = Math.min(width, available);
        } else if (left + width > window.innerWidth - viewportPad) {
          left = window.innerWidth - viewportPad - width;
        }
        left = Math.max(viewportPad, left);
        const gap = prestigeMenu ? 4 : portalAnchor ? 16 : 8;
        const spaceBelow =
          window.innerHeight - anchorRect.bottom - viewportPad - gap;
        const spaceAbove = anchorRect.top - viewportPad - gap;
        const placeBelow = spaceBelow >= 160 || spaceBelow >= spaceAbove;
        const maxHeight = Math.max(
          140,
          Math.min(prestigeMenu ? 24 * 16 : 28 * 16, placeBelow ? spaceBelow : spaceAbove),
        );
        const top = placeBelow
          ? anchorRect.bottom + gap
          : Math.max(viewportPad, anchorRect.top - gap - maxHeight);
        const sheet = document.querySelector<HTMLElement>(
          '[role="dialog"][aria-label="Listing details"]',
        );
        const inListingSheet = Boolean(sheet?.contains(box));
        setPanelStyle({
          position: "fixed",
          top,
          left,
          width: fittedWidth,
          maxHeight,
          // Listing sheet is z-200, so suggestions have to stack above it.
          // Prestige sits above the page grain and the results underneath.
          zIndex: inListingSheet ? 260 : prestigeMenu ? 120 : 90,
          ...(prestigeMenu
            ? { backgroundColor: "#111114", opacity: 1 }
            : {}),
        });
        return;
      }

      let left = shellRect.left - boxRect.left;
      const absoluteRight = shellRect.left + width;
      const overflowRight = absoluteRight - (window.innerWidth - viewportPad);
      if (overflowRight > 0) {
        left -= overflowRight;
      }
      setPanelStyle({ left, width });
    }
    syncPanel();
    window.addEventListener("resize", syncPanel);
    if (portalDesktopSuggestions) {
      window.addEventListener("scroll", syncPanel, true);
    }
    return () => {
      window.removeEventListener("resize", syncPanel);
      window.removeEventListener("scroll", syncPanel, true);
    };
  }, [
    open,
    query,
    suggestions.length,
    isMobile,
    portalDesktopSuggestions,
    fieldMenu,
    matchShellWidth,
    prestigeMenu,
  ]);

  /** Hero: dismiss desktop suggestions once the bar scrolls under the header. */
  useEffect(() => {
    if (!closeWhenHiddenBehindHeader || !open || isMobile || mobileSheetOpen) {
      return;
    }
    const box = boxRef.current;
    if (!box) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) {
          setOpen(false);
          setActiveIndex(-1);
        }
      },
      {
        root: null,
        threshold: 0,
        // Match sticky header reveal (~header + search strip).
        rootMargin: "-135px 0px 0px 0px",
      },
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [closeWhenHiddenBehindHeader, open, isMobile, mobileSheetOpen]);

  useEffect(() => {
    setQuery(initialQuery);
    const trimmed = initialQuery.trim();
    if (!trimmed) {
      // Cleared from parent — allow suggestions again.
      if (selectedQueryRef.current) selectedQueryRef.current = null;
      return;
    }
    // Parent echoing our own keystrokes/selection via onQueryChange → initialQuery.
    // Must not treat that as an external prefill or Google/listing fetch never runs.
    if (initialQuery === lastEmittedQueryRef.current) return;

    // True external prefill (saved address, remount with value, etc.).
    selectedQueryRef.current = trimmed;
    setSuggestions([]);
    closeMobileSheet();
  }, [initialQuery]);

  useEffect(() => {
    function onDocClick(event: MouseEvent) {
      if (mobileSheetOpen) return;
      const target = event.target as Node;
      if (boxRef.current?.contains(target)) return;
      if (
        portalDesktopSuggestions &&
        target instanceof Element &&
        target.closest(`[data-ac-portal="${listboxId}"]`)
      ) {
        return;
      }
      setOpen(false);
      setActiveIndex(-1);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [mobileSheetOpen, portalDesktopSuggestions, listboxId]);

  useEffect(() => {
    if (!sheetMounted || !isMobile) return;
    const release = acquireScrollLock();
    return release;
  }, [sheetMounted, isMobile]);

  useEffect(() => {
    if (!sheetMounted || !isMobile || !sheetEntered) return;
    const id = window.setTimeout(() => {
      sheetInputRef.current?.focus();
    }, 280);
    return () => window.clearTimeout(id);
  }, [sheetMounted, sheetEntered, isMobile]);

  useEffect(() => {
    if (source !== "listings") return;
    if (
      selectedQueryRef.current !== null &&
      query.trim() === selectedQueryRef.current.trim()
    ) {
      setSuggestions([]);
      setOpen(false);
      return;
    }

    const trimmed = query.trim();
    if (trimmed.length < minChars) {
      setSuggestions([]);
      setResolvedNearHref(null);
      setResolvedNearLabel(null);
      return;
    }

    const ac = new AbortController();
    const fetchGen = ++listingsFetchGenRef.current;
    const isCurrent = () =>
      !ac.signal.aborted && fetchGen === listingsFetchGenRef.current;

    const handle = window.setTimeout(async () => {
      setLoading(true);
      // Open immediately so typing always shows the panel (even while loading).
      setOpen(true);
      try {
        const listingParams = new URLSearchParams({ q: trimmed });
        if (transactionType) {
          listingParams.set("transactionType", transactionType);
        }

        const fetchPlaces = trimmed.length >= 3;
        const listingPromise = fetch(
          `/api/listings/autocomplete?${listingParams}`,
          { signal: ac.signal },
        );
        const placesPromise = fetchPlaces
          ? fetch(
              `/api/places/autocomplete?${new URLSearchParams({
                q: trimmed,
                sessionToken,
              })}`,
              { signal: ac.signal },
            ).catch(() => null)
          : Promise.resolve(null);

        const listingRes = await listingPromise;
        if (!isCurrent()) return;

        const listingData = (await listingRes.json()) as {
          suggestions: AutocompleteSuggestion[];
          needsEmailVerification?: boolean;
        };
        const inventory = listingData.suggestions ?? [];
        const invCount = inventoryHitCount(inventory);
        const listingRows =
          invCount === 0
            ? [listingsEmptySuggestion(), ...inventory]
            : inventory;

        if (
          !isCurrent() ||
          (selectedQueryRef.current !== null &&
            query.trim() === selectedQueryRef.current.trim())
        ) {
          return;
        }

        if (typeof listingData.needsEmailVerification === "boolean") {
          setApiNeedsEmailVerification(listingData.needsEmailVerification);
        }
        // Paint MLS hits immediately — don't wait on Google Places.
        setSuggestions(listingRows);
        setActiveIndex(-1);

        if (!fetchPlaces) return;

        const placesRes = await placesPromise;
        if (!isCurrent() || !placesRes?.ok) return;

        const placesData = (await placesRes.json()) as {
          suggestions: AutocompleteSuggestion[];
        };
        let places = dedupeAddressSuggestions(
          (placesData.suggestions ?? []).map((p) => placeToAddressSuggestion(p)),
        );

        const addressLike = looksLikeStreetAddress(trimmed);
        const promoteAddress = addressLike || invCount === 0;
        let around: AutocompleteSuggestion[] = [];
        let nearHref: string | null = null;
        let nearLabel: string | null = null;

        const topPlace = places[0];
        // Only resolve place details when inventory is empty or query is a
        // clear street address — skips an extra round-trip on most keystrokes.
        if (topPlace?.placeId && promoteAddress) {
          try {
            const detailRes = await fetch(
              `/api/places/details?${new URLSearchParams({
                placeId: topPlace.placeId,
                sessionToken,
              })}`,
              { signal: ac.signal },
            );
            if (detailRes.ok && isCurrent()) {
              const detailData = (await detailRes.json()) as {
                place?: AutocompleteSuggestion;
              };
              if (detailData.place) {
                const resolved = placeToAddressSuggestion({
                  ...detailData.place,
                  placeId: topPlace.placeId,
                });
                places = [
                  resolved,
                  ...places.filter((p) => p.placeId !== topPlace.placeId),
                ];
                around = suggestionsAroundPlace(resolved, transactionType);
                nearHref = nearAddressHref(resolved, transactionType);
                nearLabel = resolved.label || null;
                onPlaceResolvedRef.current?.(resolved, "auto");
              }
            }
          } catch {
            // Places details optional — still show address predictions.
          }
        }

        if (
          !isCurrent() ||
          (selectedQueryRef.current !== null &&
            query.trim() === selectedQueryRef.current.trim())
        ) {
          return;
        }

        setResolvedNearHref(nearHref);
        setResolvedNearLabel(nearLabel);
        setSuggestions(
          dedupeAddressSuggestions([...listingRows, ...places, ...around]),
        );
        setOpen(true);
        setActiveIndex(-1);
      } catch {
        if (ac.signal.aborted) return;
        // Keep prior suggestions rather than wiping on transient errors.
      } finally {
        if (isCurrent()) setLoading(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(handle);
      ac.abort();
    };
  }, [query, minChars, transactionType, source, sessionToken]);

  useEffect(() => {
    if (source !== "google") return;

    if (
      selectedQueryRef.current !== null &&
      query.trim() === selectedQueryRef.current.trim()
    ) {
      setSuggestions([]);
      setOpen(false);
      return;
    }

    const min = Math.max(minChars, 2);
    if (query.trim().length < min) {
      setSuggestions([]);
      setOpen(false);
      return;
    }

    const ac = new AbortController();
    const fetchGen = ++placesFetchGenRef.current;
    const isCurrent = () =>
      !ac.signal.aborted && fetchGen === placesFetchGenRef.current;

    const trimmedPlaces = query.trim();
    const cached = placesSuggestionCache.get(trimmedPlaces.toLowerCase());
    if (cached) {
      setSuggestions(cached);
      setOpen(cached.length > 0);
      setActiveIndex(-1);
      setLoading(false);
      return () => {
        ac.abort();
      };
    }

    // Immediate loading feedback; short debounce for Places round-trips.
    setLoading(true);
    if (fieldMenu || fieldMenuExpand) setOpen(true);

    const handle = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: trimmedPlaces,
          sessionToken,
        });
        const res = await fetch(`/api/places/autocomplete?${params}`, {
          signal: ac.signal,
        });
        if (!isCurrent()) return;
        const data = (await res.json()) as {
          suggestions: AutocompleteSuggestion[];
        };
        if (
          !isCurrent() ||
          (selectedQueryRef.current !== null &&
            query.trim() === selectedQueryRef.current.trim())
        ) {
          return;
        }
        const mapped = (data.suggestions ?? []).map((p) =>
          placeToAddressSuggestion(p),
        );
        if (mapped.length > 0) {
          placesSuggestionCache.set(trimmedPlaces.toLowerCase(), mapped);
          if (placesSuggestionCache.size > 40) {
            const first = placesSuggestionCache.keys().next().value;
            if (first) placesSuggestionCache.delete(first);
          }
        }
        setSuggestions(mapped);
        setOpen(mapped.length > 0);
        setActiveIndex(-1);
      } catch {
        if (ac.signal.aborted) return;
      } finally {
        if (isCurrent()) setLoading(false);
      }
    }, fieldMenu || fieldMenuExpand ? 90 : 150);

    return () => {
      window.clearTimeout(handle);
      ac.abort();
    };
  }, [query, minChars, source, sessionToken, fieldMenu, fieldMenuExpand]);

  async function loadEmptyState() {
    if (source !== "listings") return;
    setRecent(readLocalRecentSearches());
    setLoading(true);
    setGeoError(null);
    setResolvedNearHref(null);
    setResolvedNearLabel(null);
    try {
      const params = new URLSearchParams({ empty: "1" });
      if (transactionType) params.set("transactionType", transactionType);
      const res = await fetch(`/api/listings/autocomplete?${params}`);
      const data = (await res.json()) as {
        suggestions: AutocompleteSuggestion[];
        needsEmailVerification?: boolean;
      };
      if (typeof data.needsEmailVerification === "boolean") {
        setApiNeedsEmailVerification(data.needsEmailVerification);
      }
      setSuggestions(data.suggestions ?? []);
      setOpen(true);
      setActiveIndex(-1);
    } finally {
      setLoading(false);
    }
  }

  function remember(label: string, href: string) {
    pushLocalRecentSearch({ label, href });
  }

  async function runNearMe() {
    setGeoError(null);
    setLoading(true);
    try {
      // Shared Home/Search coordinator — reuses cache within TTL.
      const { lat, lng } = await getHomeCoordinates({
        timeout: NORMAL_LOCATION_TIMEOUT,
        maximumAge: NORMAL_LOCATION_MAX_AGE,
        emitEvent: true,
        requestPermission: true,
      });
      void persistHomeLocationIfEmpty({ lat, lng });
      const params = new URLSearchParams({
        lat: String(lat),
        lng: String(lng),
      });
      if (transactionType) params.set("transactionType", transactionType);
      const href = `/search?${params.toString()}`;
      remember("Near me", href);
      setOpen(false);
      if (onPlaceSelect) {
        onPlaceSelect({
          type: "action",
          action: "near_me",
          label: "Near me",
          lat,
          lng,
          href,
        });
        return;
      }
      pushHref(router, href);
    } catch (error) {
      setGeoError(locationErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  function releaseMobileSearchHistory() {
    if (!mobileSearchHistoryRef.current) return;
    mobileSearchHistoryRef.current = false;
    const state = window.history.state as { houzzatMobileSearch?: boolean } | null;
    if (!state?.houzzatMobileSearch) return;
    const rest = { ...state };
    delete rest.houzzatMobileSearch;
    window.history.replaceState(rest, "");
  }

  function closeMobileSheet() {
    if (
      mobileSearchHistoryRef.current &&
      (window.history.state as { houzzatMobileSearch?: boolean } | null)
        ?.houzzatMobileSearch
    ) {
      mobileSearchHistoryRef.current = false;
      window.history.back();
      return;
    }
    setMobileSheetOpen(false);
    setOpen(false);
    setActiveIndex(-1);
  }

  /** Close the sheet before a route change without popping history under the next page. */
  function dismissMobileSheetForNavigation() {
    releaseMobileSearchHistory();
    setMobileSheetOpen(false);
    setOpen(false);
    setActiveIndex(-1);
  }

  const closeMobileSheetRef = useRef(closeMobileSheet);
  closeMobileSheetRef.current = closeMobileSheet;

  // Capacitor hardware Back: register open mobile sheet (Home / header / listing AC).
  useEffect(() => {
    if (!mounted || !isMobile || !mobileSheetOpen) return;
    return registerMobileSearchSheet(() => {
      closeMobileSheetRef.current();
    });
  }, [mounted, isMobile, mobileSheetOpen]);

  // Browser Back: the first press dismisses the keyboard. The next press must
  // close this sheet and stay on the page, so the open sheet owns one history entry.
  useEffect(() => {
    if (!mounted || !isMobile || !mobileSheetOpen) return;

    const prev = (window.history.state ?? {}) as { houzzatMobileSearch?: boolean };
    if (!prev.houzzatMobileSearch) {
      window.history.pushState({ ...prev, houzzatMobileSearch: true }, "");
    }
    mobileSearchHistoryRef.current = true;

    const onPopState = () => {
      mobileSearchHistoryRef.current = false;
      setMobileSheetOpen(false);
      setOpen(false);
      setActiveIndex(-1);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [mounted, isMobile, mobileSheetOpen]);

  function runSearchFor(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) return;
    dismissMobileSheetForNavigation();

    // Exact civic + off-market flag → submit router (listing / property / safe
    // fallback). Do not short-circuit to a prior "near address" href.
    const exactCivic =
      isOffMarketPropertySearchEnabled() &&
      parseExactAddressQuery(trimmed) != null;

    // Prefer map search near the resolved Google address when available.
    if (
      !exactCivic &&
      resolvedNearHref &&
      looksLikeStreetAddress(trimmed)
    ) {
      remember(trimmed, resolvedNearHref);
      const nearLabel = resolvedNearLabel
        ? `Search near ${resolvedNearLabel}`
        : "Search near this address";
      if (onPlaceSelect) {
        onPlaceSelect({
          type: "action",
          action: "near_address",
          label: nearLabel,
          href: resolvedNearHref,
        });
        return;
      }
      if (!fillOnly) pushHref(router, resolvedNearHref);
      return;
    }

    // Inventory parents own submit routing (civic resolve + NL) via onSearchSubmit.
    if (onSearchSubmit) {
      void Promise.resolve(onSearchSubmit(trimmed));
      return;
    }

    // Standalone autocomplete (no parent submit): one submit-time route.
    if (fillOnly) return;
    void (async () => {
      const routed = await routeFreeTextInventorySearch(trimmed, {
        transactionType,
        sessionToken,
      });
      remember(trimmed, routed.href);
      pushHref(router, routed.href);
    })();
  }

  async function choose(suggestion: AutocompleteSuggestion) {
    if (suggestion.action === "listings_empty") return;

    // Close immediately and pin selection so in-flight fetches cannot reopen.
    const chooseGen = ++chooseGenRef.current;
    const stillCurrent = () => chooseGen === chooseGenRef.current;
    const optimisticLabel = (suggestion.subtitle ?? suggestion.label).trim();
    if (optimisticLabel) {
      selectedQueryRef.current = optimisticLabel;
      lastEmittedQueryRef.current = optimisticLabel;
      setQuery(optimisticLabel);
      onQueryChange?.(optimisticLabel);
    }
    listingsFetchGenRef.current += 1;
    placesFetchGenRef.current += 1;
    setOpen(false);
    setSuggestions([]);
    setActiveIndex(-1);
    setLoading(Boolean(suggestion.placeId));

    if (suggestion.action === "near_me") {
      dismissMobileSheetForNavigation();
      runNearMe();
      return;
    }
    if (suggestion.action === "search_for") {
      if (locationScope === "cityArea" && fillOnly) {
        const label = (suggestion.label || query).trim();
        if (!label) return;
        selectedQueryRef.current = label;
        lastEmittedQueryRef.current = label;
        setQuery(label);
        dismissMobileSheetForNavigation();
        setSuggestions([]);
        onQueryChange?.(label);
        onPlaceSelect?.({
          type: "city",
          group: "cities",
          label,
        });
        return;
      }
      runSearchFor(query);
      return;
    }

    let resolved = suggestion;
    let skipPlacesDetails = false;

    // Exact-address resolve on select only (never per keystroke).
    // fillOnly valuation/forms skip resolve; inventory chrome (fillOnly +
    // onSearchSubmit) still resolves so listing sheet matches homepage/header.
    const allowSelectResolve = !fillOnly || Boolean(onSearchSubmit);
    if (
      isOffMarketPropertySearchEnabled() &&
      source === "listings" &&
      allowSelectResolve &&
      isResidentialAddressSuggestion(suggestion)
    ) {
      setLoading(true);
      try {
        // Prefer the typed civic phrase when it parses — Photon may paint a
        // house number onto a street-level hit without a placeId/housenumber.
        const typedExact = parseExactAddressQuery(query.trim());
        const suggestionLine = [
          suggestion.label,
          suggestion.city,
          suggestion.province,
        ]
          .filter(Boolean)
          .join(", ");
        const queryForResolve = typedExact
          ? query.trim()
          : suggestionLine || query.trim();
        const apiResult = await fetchPropertyAddressResolve({
          query: queryForResolve,
          placeId: suggestion.placeId,
          unitNumber: suggestion.unitNumber,
          sessionToken,
        });
        if (!stillCurrent()) return;
        const decision = decideSearchAddressNavigation(apiResult, {
          transactionType,
          fallbackLat: suggestion.lat,
          fallbackLng: suggestion.lng,
          fallbackCity: suggestion.city,
        });

        if (decision.kind === "listing") {
          dismissMobileSheetForNavigation();
          setSuggestions([]);
          remember(suggestion.label, decision.href);
          // Listing sheet chrome (fillOnly + onPlaceSelect) must keep the sheet
          // stack via openListingSheet — not a bare router push.
          if (fillOnly && onPlaceSelect) {
            onPlaceSelect({
              type: "listing",
              group: "listings",
              label: suggestion.label,
              mlsNumber: decision.mlsNumber,
              href: decision.href,
            });
            return;
          }
          pushHref(router, decision.href);
          return;
        }

        if (decision.kind === "property_prepared") {
          rememberPreparedPropertyAddress(decision.prepared);
          dismissMobileSheetForNavigation();
          setSuggestions([]);
          remember(suggestion.label, decision.prepared.path);
          if (fillOnly && onPlaceSelect) {
            onPlaceSelect({
              type: "place",
              group: "addresses",
              label: suggestion.label,
              href: decision.prepared.path,
              ...decision.suggestionPatch,
            });
            return;
          }
          pushHref(router, decision.prepared.path);
          return;
        }

        if (decision.kind === "nearby") {
          resolved = {
            ...suggestion,
            ...decision.suggestionPatch,
            placeId: suggestion.placeId ?? decision.suggestionPatch.placeId,
            type: "place",
            group: "addresses",
          };
          skipPlacesDetails = true;

          const addressRow = placeToAddressSuggestion(resolved);
          const around = suggestionsAroundPlace(resolved, transactionType);
          const filled =
            resolved.city && resolved.province
              ? `${resolved.label}, ${resolved.city}, ${resolved.province}`
              : (resolved.subtitle ?? resolved.label);
          selectedQueryRef.current = filled;
          lastEmittedQueryRef.current = filled;
          setQuery(filled);
          onQueryChange?.(filled);
          onPlaceResolvedRef.current?.(addressRow, "selected");
          const nearHref =
            decision.nearbyHref ??
            nearAddressHref(resolved, transactionType);
          setResolvedNearHref(nearHref);
          setResolvedNearLabel(resolved.label || null);
          setSuggestions([addressRow, ...around]);
          setOpen(true);
          setActiveIndex(around.length > 0 ? 1 : 0);
          setGeoError(null);
          return;
        }

        // UNRESOLVABLE — graceful nearby fallback when coords exist.
        if (decision.kind === "unresolvable") {
          if (decision.nearbyHref) {
            setGeoError(null);
            setResolvedNearHref(decision.nearbyHref);
            setResolvedNearLabel(suggestion.label || null);
            const addressRow = placeToAddressSuggestion(suggestion);
            const around = suggestionsAroundPlace(suggestion, transactionType);
            setSuggestions([addressRow, ...around]);
            setOpen(true);
            setActiveIndex(around.length > 0 ? 1 : 0);
            return;
          }
          setGeoError(decision.message);
          closeMobileSheet();
          return;
        }
      } catch {
        // Resolver optional — fall through to existing Places details / nearby.
      } finally {
        if (stillCurrent()) setLoading(false);
      }
    }

    if (suggestion.placeId && !skipPlacesDetails) {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          placeId: suggestion.placeId,
          sessionToken,
        });
        const res = await fetch(`/api/places/details?${params}`);
        if (!stillCurrent()) return;
        const data = (await res.json()) as {
          place?: AutocompleteSuggestion;
        };
        if (!stillCurrent()) return;
        if (data.place) {
          resolved = {
            ...data.place,
            placeId: suggestion.placeId,
            group: suggestion.group ?? "addresses",
            type: "place",
          };
        }
      } finally {
        if (stillCurrent()) setLoading(false);
      }

      // Valuation / fillOnly Google forms: if Places details omitted city/coords,
      // try the civic address resolver (exact house only — never invent pins).
      const needsCivicFallback =
        fillOnly &&
        source === "google" &&
        (typeof resolved.lat !== "number" ||
          typeof resolved.lng !== "number" ||
          !resolved.city?.trim());
      if (needsCivicFallback) {
        setLoading(true);
        try {
          const queryForResolve = [
            suggestion.label,
            suggestion.city,
            suggestion.province,
          ]
            .filter(Boolean)
            .join(", ")
            .trim() || query.trim();
          const apiResult = await fetchPropertyAddressResolve({
            query: queryForResolve,
            placeId: suggestion.placeId,
            unitNumber: suggestion.unitNumber,
            sessionToken,
          });
          if (!stillCurrent()) return;
          if (apiResult.ok) {
            const patch = {
              label: apiResult.address.streetNumber
                ? [
                    apiResult.address.streetNumber,
                    apiResult.address.streetName,
                  ]
                    .filter(Boolean)
                    .join(" ")
                : suggestion.label,
              city: apiResult.address.city ?? undefined,
              community: apiResult.address.community,
              province: apiResult.address.province ?? undefined,
              postalCode: apiResult.address.postalCode,
              unitNumber: apiResult.address.unitNumber,
              lat: apiResult.address.lat ?? undefined,
              lng: apiResult.address.lng ?? undefined,
              placeId: apiResult.address.placeId ?? suggestion.placeId,
              houseNumber: apiResult.address.streetNumber,
            };
            // Reject street-centroid resolves (no civic number).
            if (
              typeof patch.lat === "number" &&
              typeof patch.lng === "number" &&
              patch.city?.trim() &&
              patch.houseNumber?.trim()
            ) {
              resolved = {
                ...resolved,
                ...patch,
                type: "place",
                group: "addresses",
              };
            }
          }
        } catch {
          // Resolver optional — parent form may still attempt verify on submit.
        } finally {
          if (stillCurrent()) setLoading(false);
        }
      }

      // Selecting a Google address on Buy/Rent → show around-options in-panel
      // when caller didn't pass a custom handler that navigates immediately.
      if (source === "listings" && !fillOnly) {
        if (!stillCurrent()) return;
        const addressRow = placeToAddressSuggestion(resolved);
        const around = suggestionsAroundPlace(resolved, transactionType);
        const filled =
          resolved.city && resolved.province
            ? `${resolved.label}, ${resolved.city}, ${resolved.province}`
            : (resolved.subtitle ?? resolved.label);
        selectedQueryRef.current = filled;
        lastEmittedQueryRef.current = filled;
        setQuery(filled);
        onQueryChange?.(filled);
        onPlaceResolvedRef.current?.(addressRow, "selected");
        setResolvedNearHref(nearAddressHref(resolved, transactionType));
        setResolvedNearLabel(resolved.label || null);
        setSuggestions([addressRow, ...around]);
        setOpen(true);
        setActiveIndex(around.length > 0 ? 1 : 0);
        // Keep mobile sheet open so around-options stay usable above the keyboard.
        return;
      }
    }

    if (!stillCurrent()) return;

    const filled =
      resolved.city && resolved.province
        ? `${resolved.label}, ${resolved.city}, ${resolved.province}`
        : (resolved.subtitle ?? resolved.label);
    selectedQueryRef.current = filled;
    lastEmittedQueryRef.current = filled;
    setQuery(filled);
    dismissMobileSheetForNavigation();
    setSuggestions([]);
    onQueryChange?.(filled);

    if (resolved.href && !fillOnly) {
      remember(resolved.label, resolved.href);
    }

    if (onPlaceSelect) {
      onPlaceSelect(resolved);
      return;
    }
    if (fillOnly) return;
    if (resolved.href) {
      pushHref(router, resolved.href);
    }
  }

  const recentAsSuggestions: AutocompleteSuggestion[] =
    source === "listings" && query.trim().length < minChars
      ? recent.map((row) => ({
          type: "action" as const,
          group: "recent" as const,
          label: row.label,
          subtitle: "Recent search",
          href: row.href,
        }))
      : [];

  const trimmedQuery = query.trim();
  const searchForRow: AutocompleteSuggestion | null =
    source === "listings" && trimmedQuery.length >= minChars
      ? resolvedNearHref && looksLikeStreetAddress(trimmedQuery)
        ? {
            type: "action",
            group: "actions",
            action: "search_for",
            label: resolvedNearLabel
              ? `Search near ${resolvedNearLabel}`
              : "Search near this address",
            subtitle: "Map homes around the matched place",
            href: resolvedNearHref,
          }
        : {
            type: "action",
            group: "actions",
            action: "search_for",
            label: `Search for “${trimmedQuery}”`,
            subtitle: "Apply filters from this phrase",
          }
      : null;

  const scopedSuggestions =
    locationScope === "cityArea"
      ? suggestions.filter(isCityAreaSuggestion)
      : suggestions;
  const displaySuggestions =
    locationScope === "cityArea"
      ? scopedSuggestions
      : source === "listings" && query.trim().length < minChars
        ? [...recentAsSuggestions, ...suggestions]
        : suggestions;

  const sections = groupSuggestions(displaySuggestions, GROUP_ORDER);
  const cityAreaSearchRow =
    locationScope === "cityArea" && trimmedQuery.length >= minChars
      ? ({
          type: "action" as const,
          group: "actions" as const,
          action: "search_for" as const,
          label: trimmedQuery,
          subtitle: "Use this city / area",
        } satisfies AutocompleteSuggestion)
      : null;
  const flat = flatFromGroups(
    sections,
    locationScope === "cityArea"
      ? cityAreaSearchRow
        ? [cityAreaSearchRow]
        : []
      : searchForRow
        ? [searchForRow]
        : [],
  ).filter((s) => s.action !== "listings_empty");

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      if (query.trim().length < minChars && source === "listings") {
        void loadEmptyState();
      }
      return;
    }
    if (!open || flat.length === 0) {
      if (event.key === "Enter") {
        event.preventDefault();
        runSearchFor(query);
      }
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((i) => (i + 1) % flat.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((i) => (i <= 0 ? flat.length - 1 : i - 1));
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      if (isMobile && mobileSheetOpen) {
        closeMobileSheet();
      } else {
        setOpen(false);
        setActiveIndex(-1);
      }
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (activeIndex >= 0 && flat[activeIndex]) {
        void choose(flat[activeIndex]!);
      } else {
        runSearchFor(query);
      }
    }
  }

  function onQueryInputChange(value: string) {
    selectedQueryRef.current = null;
    lastEmittedQueryRef.current = value;
    setResolvedNearHref(null);
    setResolvedNearLabel(null);
    setQuery(value);
    onQueryChange?.(value);
  }

  function clearQuery() {
    chooseGenRef.current += 1;
    listingsFetchGenRef.current += 1;
    placesFetchGenRef.current += 1;
    selectedQueryRef.current = null;
    lastEmittedQueryRef.current = "";
    setResolvedNearHref(null);
    setResolvedNearLabel(null);
    setQuery("");
    setSuggestions([]);
    setActiveIndex(-1);
    setOpen(false);
    setLoading(false);
    onQueryChange?.("");
    onClear?.();
    if (isMobile && mobileSheetOpen) {
      sheetInputRef.current?.focus();
      void loadEmptyState();
    }
  }

  function openFromFocus() {
    if (fieldMenu) {
      if (
        selectedQueryRef.current !== null &&
        query.trim() === selectedQueryRef.current.trim()
      ) {
        return;
      }
      if (suggestions.length > 0) setOpen(true);
      return;
    }
    if (isMobile) {
      setMobileSheetOpen(true);
    } else if (
      selectedQueryRef.current !== null &&
      query.trim() === selectedQueryRef.current.trim()
    ) {
      // Desktop: prefill / already-chosen address — don't reopen suggestions.
      return;
    }
    if (source === "listings" && query.trim().length < minChars) {
      void loadEmptyState();
      return;
    }
    if (suggestions.length > 0 || displaySuggestions.length > 0) {
      setOpen(true);
    } else if (isMobile) {
      setOpen(true);
    }
  }

  function onSuggestionActivate(suggestion: AutocompleteSuggestion) {
    if (suggestion.href && suggestion.group === "recent") {
      remember(suggestion.label, suggestion.href);
      dismissMobileSheetForNavigation();
      if (onPlaceSelect) {
        onPlaceSelect(suggestion);
        return;
      }
      pushHref(router, suggestion.href);
      return;
    }
    void choose(suggestion);
  }

  function renderSuggestionList(options?: { large?: boolean }): ReactNode {
    const large = Boolean(options?.large);
    const showResults = sections.length > 0 || searchForRow;
    if (!showResults) {
      return (
        <p
          className={cn(
            "px-4 py-8 text-center text-ink/50",
            large ? "text-base" : "text-[15px]",
          )}
        >
          {loading ? "Searching…" : "Start typing an address, city, or MLS® #"}
        </p>
      );
    }

    return (
      <>
        {sections.map((section) => (
          <div key={section.group} className="pb-0.5">
            <div className="flex items-center justify-between gap-3 px-4 py-2">
              <p
                className={cn(
                  "font-semibold uppercase text-ink/50",
                  royalMenu ? "text-[10px] tracking-[0.18em] text-[#8d6b32]" : "tracking-[0.06em]",
                  !royalMenu && (large ? "text-sm" : "text-xs"),
                )}
              >
                {section.label}
              </p>
              {section.group === "recent" ? (
                <button
                  type="button"
                  className={cn(
                    "font-semibold text-canopy hover:underline",
                    large ? "text-sm" : "text-xs",
                  )}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    clearLocalRecentSearches();
                    setRecent([]);
                    setSuggestions((prev) =>
                      prev.filter((row) => row.group !== "recent"),
                    );
                  }}
                >
                  Clear
                </button>
              ) : null}
            </div>
            <ul className="divide-y divide-line/70">
              {section.items.map((suggestion) => {
                if (suggestion.action === "listings_empty") {
                  return (
                    <li key="listings-empty">
                      <p
                        className={cn(
                          "px-4 py-3 text-center font-medium leading-snug text-ink/55",
                          large ? "text-base" : "text-[15px]",
                        )}
                      >
                        {suggestion.label}
                      </p>
                    </li>
                  );
                }
                const index = flat.indexOf(suggestion);
                const active = index === activeIndex;
                const isListingRich =
                  suggestion.type === "listing" || suggestion.type === "mls";
                return (
                  <li
                    // Index is unique in the flattened list; labels alone collide
                    // (e.g. two "Waterloo Court" address rows without mlsNumber).
                    key={`${listboxId}-row-${index}`}
                  >
                    <button
                      type="button"
                      id={`${listboxId}-opt-${index}`}
                      role="option"
                      aria-selected={active}
                      className={cn(
                        "w-full px-4 text-left transition",
                        royalMenu ? "hover:bg-[#f6f1e8]" : "hover:bg-mist/80",
                        isListingRich
                          ? "block"
                          : "flex items-stretch gap-3.5",
                        large ? "py-3.5" : "py-3",
                        active && (royalMenu ? "bg-[#f6f1e8]" : "bg-mist/80"),
                      )}
                      onMouseDown={(event) => {
                        // Keep input focus so the panel doesn't dismiss before click.
                        event.preventDefault();
                      }}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => onSuggestionActivate(suggestion)}
                    >
                      {isListingRich ? (
                        <SuggestionListingRow
                          suggestion={suggestion}
                          large={large}
                          restrictedLabel={restrictedListingLabel}
                        />
                      ) : (
                        <SuggestionSimpleRow
                          suggestion={suggestion}
                          large={large}
                          royal={royalMenu}
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {searchForRow ? (
          <div className="border-t border-line/70 pt-0.5">
            <button
              type="button"
              id={`${listboxId}-opt-${flat.length - 1}`}
              role="option"
              aria-selected={activeIndex === flat.length - 1}
              className={cn(
                "flex w-full items-start gap-3 px-4 text-left transition",
                royalMenu ? "hover:bg-[#f6f1e8]" : "hover:bg-mist/80",
                large ? "py-3.5" : "py-3",
                activeIndex === flat.length - 1 &&
                  (royalMenu ? "bg-[#f6f1e8]" : "bg-mist/80"),
              )}
              onMouseDown={(event) => {
                // Keep input focus so the panel doesn't dismiss before click.
                event.preventDefault();
              }}
              onMouseEnter={() => setActiveIndex(flat.length - 1)}
              onClick={() => {
                if (searchForRow.href) {
                  remember(searchForRow.label, searchForRow.href);
                  dismissMobileSheetForNavigation();
                  if (onPlaceSelect) {
                    onPlaceSelect(searchForRow);
                    return;
                  }
                  pushHref(router, searchForRow.href);
                  return;
                }
                runSearchFor(query);
              }}
            >
              <Search
                className={cn(
                  "mt-0.5 shrink-0",
                  royalMenu ? "text-[#c8a66a]" : "text-canopy",
                  large ? "size-6" : "size-5",
                )}
              />
              <span className="min-w-0">
                <span
                  className={cn(
                    "block font-semibold text-ink",
                    large ? "text-lg" : "text-[15px]",
                  )}
                >
                  {searchForRow.label}
                </span>
                <span
                  className={cn(
                    "mt-0.5 block text-ink/55",
                    large ? "text-base" : "text-sm",
                  )}
                >
                  {searchForRow.subtitle}
                </span>
              </span>
            </button>
          </div>
        ) : null}
      </>
    );
  }

  const desktopPanelOpen =
    !fieldMenu &&
    !isMobile &&
    open &&
    (sections.length > 0 || Boolean(searchForRow) || loading);

  const fieldMenuOpen =
    fieldMenu && open && (flat.length > 0 || loading);
  const fieldMenuRows = flat.slice(
    0,
    Math.max(1, Math.min(12, fieldMenuMaxItems)),
  );

  const mobilePortal =
    mounted && isMobile && sheetMounted
      ? createPortal(
          <div
            className={cn(
              "fixed inset-0 flex flex-col will-change-transform",
              mobileSheetZClassName,
              "transition-[transform,opacity] duration-300 ease-out",
              sheetEntered
                ? "translate-x-0 opacity-100"
                : "translate-x-full opacity-0",
            )}
            style={
              royalMenu
                ? { background: "#f6f1e8" }
                : prestigeMenu
                  ? { background: "#060607", color: "#f2eee6" }
                  : {
                      background:
                        "radial-gradient(1600px 1100px at 8% -12%, rgb(var(--tenant-primary-rgb) / 0.12), rgb(var(--tenant-primary-rgb) / 0) 72%), radial-gradient(1400px 1000px at 92% -8%, rgb(var(--tenant-accent-rgb) / 0.1), rgb(var(--tenant-accent-rgb) / 0) 70%), var(--mist)",
                    }
            }
            role="dialog"
            aria-modal="true"
            aria-label="Search homes"
            data-prestige-search={prestigeMenu ? "" : undefined}
          >
            <div
              className={cn(
                "shrink-0 border-b px-3 pb-3.5 pt-[max(0.85rem,env(safe-area-inset-top))]",
                royalMenu ? "border-[#c8a66a]/40 text-[#f7f4ee]" : "border-white/15 bg-canopy text-white",
              )}
              style={royalMenu ? { background: "#071629" } : undefined}
            >
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={closeMobileSheet}
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-white transition active:bg-white/15 hover:bg-white/10"
                  aria-label="Close search"
                >
                  <ArrowLeft className="size-5" strokeWidth={2.2} aria-hidden />
                </button>
                <div className="relative min-w-0 flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/40"
                    aria-hidden
                  />
                  <Input
                    ref={sheetInputRef}
                    value={query}
                    onChange={(event) => onQueryInputChange(event.target.value)}
                    onKeyDown={onKeyDown}
                    placeholder={placeholder}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={open}
                    aria-controls={listboxId}
                    aria-activedescendant={
                      activeIndex >= 0
                        ? `${listboxId}-opt-${activeIndex}`
                        : undefined
                    }
                    className={cn(
                      "h-11 rounded-xl border-0 bg-white pl-10 text-[15px] text-ink shadow-[0_1px_2px_rgb(0_0_0/0.1)] placeholder:text-ink/45 focus-visible:ring-2 focus-visible:ring-white/50",
                      query.trim() ? "pr-10" : undefined,
                    )}
                    autoComplete="street-address"
                    enterKeyHint="search"
                  />
                  {query.trim() ? (
                    <button
                      type="button"
                      onClick={clearQuery}
                      className="absolute right-2 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-ink/45 transition hover:bg-ink/5 hover:text-ink/70"
                      aria-label="Clear search"
                    >
                      <X className="size-4" aria-hidden />
                    </button>
                  ) : loading ? (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink/40">
                      …
                    </span>
                  ) : null}
                </div>
              </div>
              {geoError ? (
                <p className="mt-2 px-1 text-sm text-white/90">{geoError}</p>
              ) : null}
            </div>
            <div
              id={listboxId}
              role="listbox"
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))]"
            >
              {renderSuggestionList({ large: true })}
            </div>
          </div>,
          document.body,
        )
      : null;

  const desktopListbox = desktopPanelOpen ? (
    <div
      id={listboxId}
      role="listbox"
      data-ac-portal={listboxId}
      data-prestige-search={prestigeMenu ? "" : undefined}
      style={panelStyle}
      className={cn(
        "overflow-auto border py-1.5 shadow-lg",
        royalMenu
          ? "rounded-none border-[#e6dccb] bg-[#fffdf8] shadow-[0_24px_48px_-28px_rgba(7,22,41,0.5)]"
          : prestigeMenu
            ? "rounded-none border-[rgba(242,238,230,0.16)] bg-[#111114] text-[#f2eee6]"
            : "rounded-md border-line bg-surface",
        listboxClassName,
        !portalDesktopSuggestions &&
          "absolute z-50 mt-4 max-h-[min(28rem,70vh)] w-full",
      )}
    >
      {renderSuggestionList()}
    </div>
  ) : null;

  /** Prefer listing-sheet dialog root so suggestions stack above panel content
   * but under sheet chrome (z-50). Full-page listing portals to document.body. */
  function desktopSuggestionPortalRoot(): HTMLElement {
    const box = boxRef.current;
    const sheet = document.querySelector<HTMLElement>(
      '[role="dialog"][aria-label="Listing details"]',
    );
    if (box && sheet?.contains(box)) return sheet;
    return document.body;
  }

  return (
    <div ref={boxRef} className={cn("relative", className)}>
      {/*
        Keep clear/X scoped to the input row. When fieldMenuExpand grows the
        container with suggestion rows, absolute top-1/2 would otherwise sit
        over a suggestion (stray X on e.g. "Obelisk Way").
      */}
      <div className="relative">
        <Search
          className={cn(
            "pointer-events-none absolute left-3 top-1/2 z-[1] size-4 -translate-y-1/2 text-ink/40",
            iconClassName,
          )}
          aria-hidden
        />
        <Input
          value={query}
          onChange={(event) => onQueryInputChange(event.target.value)}
          onFocus={openFromFocus}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isMobile ? mobileSheetOpen : open}
          aria-controls={listboxId}
          aria-activedescendant={
            activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
          }
          className={cn(
            "rounded-md pl-10 text-[15px]",
            query.trim() ? "pr-10" : undefined,
            inputClassName,
          )}
          autoComplete="street-address"
          readOnly={isMobile && !fieldMenu}
          inputMode={isMobile && !fieldMenu ? "none" : undefined}
          onClick={() => {
            if (isMobile && !fieldMenu) openFromFocus();
          }}
        />
        {query.trim() && !mobileSheetOpen ? (
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              clearQuery();
            }}
            className={cn(
              "absolute right-2 top-1/2 z-[1] inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-ink/45 transition hover:bg-ink/5 hover:text-ink/70",
              clearClassName,
            )}
            aria-label="Clear search"
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : loading && !mobileSheetOpen ? (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink/40">
            …
          </span>
        ) : null}
      </div>
      {fieldMenuOpen ? (
        <div
          id={listboxId}
          role="listbox"
          className={cn(
            "overflow-auto border py-1",
            royalMenu
              ? "rounded-none border-[#e6dccb] bg-[#fffdf8]"
              : "rounded-xl border-line/80 bg-white",
            fieldMenuExpand
              ? "relative mt-1.5 max-h-[13.5rem] shadow-none"
              : "absolute left-0 right-0 top-full z-30 mt-1 max-h-56 shadow-[0_12px_28px_-16px_rgba(16,28,24,0.45)]",
          )}
        >
          {fieldMenuRows.length === 0 ? (
            <p className="px-3 py-2 text-sm text-ink/50">Searching…</p>
          ) : (
            <ul>
              {fieldMenuRows.map((suggestion, index) => {
                const active = index === activeIndex;
                return (
                  <li key={`${listboxId}-field-${index}`}>
                    <button
                      type="button"
                      id={`${listboxId}-opt-${index}`}
                      role="option"
                      aria-selected={active}
                      className={cn(
                        "flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition",
                        royalMenu ? "hover:bg-[#f6f1e8]" : "hover:bg-canopy/5",
                        active && (royalMenu ? "bg-[#f6f1e8]" : "bg-canopy/5"),
                      )}
                      onMouseDown={(event) => {
                        event.preventDefault();
                      }}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => onSuggestionActivate(suggestion)}
                    >
                      <MapPin
                        className={cn(
                          "mt-0.5 size-3.5 shrink-0",
                          royalMenu ? "text-[#c8a66a]" : "text-canopy",
                        )}
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium leading-snug text-ink">
                          {suggestion.label}
                        </span>
                        {suggestion.subtitle ? (
                          <span className="mt-0.5 block truncate text-xs leading-snug text-ink/50">
                            {suggestion.subtitle}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
      {geoError && !mobileSheetOpen ? (
        <p className="absolute left-0 top-full z-50 mt-1 text-sm text-danger">
          {geoError}
        </p>
      ) : null}
      {desktopListbox ? (
        portalDesktopSuggestions && mounted ? (
          createPortal(desktopListbox, desktopSuggestionPortalRoot())
        ) : (
          desktopListbox
        )
      ) : null}
      {mobilePortal}
    </div>
  );
}

function isCityAreaSuggestion(suggestion: AutocompleteSuggestion): boolean {
  if (suggestion.type === "city" || suggestion.group === "cities") return true;
  if (suggestion.type === "community" || suggestion.group === "communities") {
    return true;
  }
  if (suggestion.group === "popular") return true;
  return false;
}

function suggestionKindLabel(suggestion: AutocompleteSuggestion): string | null {
  if (suggestion.type === "place" || suggestion.group === "addresses") {
    return "Address";
  }
  if (suggestion.group === "cities" || suggestion.type === "city") {
    return "City";
  }
  if (suggestion.group === "communities" || suggestion.type === "community") {
    return "Community";
  }
  if (suggestion.group === "around") {
    return "Area";
  }
  if (suggestion.group === "recent") {
    return "Recent";
  }
  if (suggestion.group === "popular") {
    return "Popular";
  }
  return null;
}

function SuggestionSimpleRow({
  suggestion,
  large = false,
  royal = false,
}: {
  suggestion: AutocompleteSuggestion;
  large?: boolean;
  royal?: boolean;
}) {
  const kind = suggestionKindLabel(suggestion);
  const isRecent = suggestion.group === "recent";
  const Icon = isRecent ? History : MapPin;
  return (
    <>
      <Icon
        className={cn(
          "mt-0.5 shrink-0",
          royal ? "text-[#c8a66a]" : "text-canopy",
          large ? "size-5" : "size-4",
        )}
        aria-hidden
      />
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block font-medium leading-snug text-ink",
            large ? "text-base" : "text-sm",
          )}
        >
          {suggestion.label}
        </span>
        {suggestion.subtitle ? (
          <span
            className={cn(
              "mt-0.5 block leading-snug text-ink/55",
              large ? "text-sm" : "text-xs",
            )}
          >
            {suggestion.subtitle}
          </span>
        ) : null}
      </span>
      {kind ? (
        <span
          className={cn(
            "shrink-0 self-center font-medium text-ink/40",
            large ? "text-sm" : "text-xs",
          )}
        >
          {kind}
        </span>
      ) : null}
    </>
  );
}

function suggestionListingAge(suggestion: AutocompleteSuggestion): string | null {
  const addedAt = resolveListingAddedAt({
    listedAt: suggestion.listedAt,
    updatedAtMls: suggestion.updatedAtMls,
  });
  if (addedAt) {
    return formatRelativeAge(addedAt);
  }
  if (suggestion.daysOnMarket != null) {
    if (suggestion.daysOnMarket <= 0) return "just now";
    if (suggestion.daysOnMarket === 1) return "1 day ago";
    return `${suggestion.daysOnMarket} days ago`;
  }
  return null;
}

/** Street vs "City - Area" for mobile two-line address. */
function suggestionAddressParts(suggestion: AutocompleteSuggestion): {
  street: string;
  locality: string | null;
} {
  const city = suggestion.city?.trim() || null;
  const community = suggestion.community?.trim() || null;
  const locality =
    city && community ? `${city} - ${community}` : city || community;

  let street = suggestion.label.trim();
  if (locality) {
    const suffix = `, ${locality}`;
    if (street.toLowerCase().endsWith(suffix.toLowerCase())) {
      street = street.slice(0, -suffix.length).trim();
    }
  }

  return { street: street || suggestion.label, locality };
}

function SuggestionListingRow({
  suggestion,
  large = false,
  restrictedLabel = "Sign in required",
}: {
  suggestion: AutocompleteSuggestion;
  large?: boolean;
  /** Visitor: Sign in required. Verify-locked: Email verification required. */
  restrictedLabel?: string;
}) {
  const statusLabel = suggestion.status
    ? listingStatusLabel(
        suggestion.status,
        suggestion.transactionType ?? "SALE",
      )
    : null;
  const detailsLocked =
    suggestion.status &&
    !isOnMarketListingStatus(suggestion.status) &&
    suggestion.listPrice == null;
  const typeLabel = suggestion.propertyType
    ? propertyTypeLabel(suggestion.propertyType)
    : null;
  const ageLabel = suggestionListingAge(suggestion);
  const brokerage = suggestion.brokerageName?.trim() || null;
  const metaLine = [ageLabel, suggestion.mlsNumber, brokerage]
    .filter(Boolean)
    .join(", ");
  const { street, locality } = suggestionAddressParts(suggestion);

  return (
    <span className="flex w-full min-w-0 flex-col gap-1.5">
      <span className="flex w-full min-w-0 items-stretch gap-3.5">
        <span
          className={cn(
            "relative shrink-0 overflow-hidden rounded-md bg-mist",
            large ? "size-[5.5rem]" : "size-20",
          )}
        >
          {suggestion.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={suggestion.imageUrl}
              alt=""
              className="size-full object-cover"
            />
          ) : (
            <span className="flex size-full items-center justify-center text-xs text-ink/35">
              MLS
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex items-baseline justify-between gap-3">
            {detailsLocked ? (
              <span
                className={cn(
                  "font-semibold text-ink/55",
                  large ? "text-lg" : "text-base",
                )}
              >
                {restrictedLabel}
              </span>
            ) : suggestion.listPrice != null ? (
              <span
                className={cn(
                  "font-bold tracking-tight text-canopy",
                  large ? "text-xl" : "text-lg",
                )}
              >
                {formatListPrice(
                  suggestion.listPrice,
                  suggestion.transactionType ?? "SALE",
                )}
              </span>
            ) : (
              <span />
            )}
            {statusLabel ? (
              <span
                className={cn(
                  "shrink-0 text-base font-bold",
                  suggestion.status === "ACTIVE"
                    ? "text-canopy"
                    : suggestion.status === "SOLD_CONDITIONAL"
                      ? "text-amber"
                      : "text-danger",
                )}
              >
                {statusLabel}
              </span>
            ) : null}
          </span>

          {locality ? (
            <>
              <span
                className={cn(
                  "space-y-0.5",
                  large ? "block" : "block sm:hidden",
                )}
              >
                <span
                  className={cn(
                    "block truncate font-medium leading-snug text-ink",
                    large ? "text-[15px]" : "text-base",
                  )}
                >
                  {street}
                </span>
                <span className="block truncate text-sm font-medium text-ink/70">
                  {locality}
                </span>
              </span>
              <span
                className={cn(
                  "truncate font-medium leading-snug text-ink",
                  large ? "hidden" : "hidden sm:block text-base",
                  large && "text-[15px]",
                )}
              >
                {suggestion.label}
              </span>
            </>
          ) : (
            <span
              className={cn(
                "block truncate font-medium leading-snug text-ink",
                large ? "text-[15px]" : "text-base",
              )}
            >
              {suggestion.label}
            </span>
          )}

          <span className="flex items-center justify-between gap-3">
            {typeLabel ? (
              <span className="min-w-0 truncate text-sm font-bold text-ink">
                {typeLabel}
              </span>
            ) : (
              <span />
            )}
            <span className="inline-flex shrink-0 items-center gap-x-2.5 text-sm font-bold text-ink">
              {suggestion.beds != null ? (
                <span className="inline-flex items-center gap-1">
                  <Bed
                    className={cn(
                      "text-canopy",
                      large ? "size-3.5" : "size-4",
                    )}
                    aria-hidden
                  />
                  {formatListingBedsLabel({
                    beds: suggestion.beds,
                    bedsLabel: suggestion.bedsLabel,
                  })}
                </span>
              ) : null}
              {suggestion.baths != null ? (
                <span className="inline-flex items-center gap-1">
                  <Bath
                    className={cn(
                      "text-canopy",
                      large ? "size-3.5" : "size-4",
                    )}
                    aria-hidden
                  />
                  {suggestion.baths}
                  <span className="sr-only">bathrooms</span>
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1">
                <Car
                  className={cn(
                    "text-canopy",
                    large ? "size-3.5" : "size-4",
                  )}
                  aria-hidden
                />
                {suggestion.parkingSpaces ?? 0}
                <span className="sr-only">parking spaces</span>
              </span>
            </span>
          </span>
        </span>
      </span>

      {metaLine ? (
        <span
          className={cn(
            "block w-full truncate font-medium text-ink/65",
            large ? "text-[13px]" : "text-sm",
          )}
        >
          {metaLine}
        </span>
      ) : null}
    </span>
  );
}
