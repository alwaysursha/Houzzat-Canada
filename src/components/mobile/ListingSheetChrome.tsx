"use client";

import {
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Link2,
  Search,
  Share2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSavedListingToggle } from "@/components/account/useSavedListingToggle";
import { LazyAddressAutocomplete } from "@/components/listings/LazyAddressAutocomplete";
import { SignaturePortalDarkWordmark } from "@/components/templates/signature-portal/SignaturePortalDarkWordmark";
import { mlsNumberFromListingHref } from "@/lib/listings/gallery-client";
import { useTenantBrand, useTenantDisplayName } from "@/components/tenancy/TenantBrandProvider";
import { isSignaturePortalTemplateId } from "@/lib/tenancy/templates";
import { HIGH_OCTANE_STAGING_WORKSPACE_SLUG } from "@/lib/tenancy/templates/high-octane-staging-slug";
import { HIGH_OCTANE_LOGO_URL } from "@/lib/tenancy/templates/resolve-royal-collection-view";
import {
  signaturePortalLogoDisplaySrc,
  signaturePortalWordmarkOnDarkSrc,
} from "@/lib/tenancy/templates/signature-portal-logo";
import { leaveListingSheetThenGo } from "@/lib/listings/navigate-listing";
import {
  backListingSheet,
  closeListingSheet,
  openListingSheet,
  replaceListingSheet,
} from "@/lib/mobile/listing-sheet-store";
import {
  isListingSheetSearchOpen,
  setListingSheetSearchOpen,
  subscribeListingSheetSearchClose,
} from "@/lib/mobile/listing-sheet-search";
import { routeFreeTextInventorySearch } from "@/lib/listings/unified-search-route";
import { pushLocalRecentSearch } from "@/lib/listings/recent-searches-local";
import type { AutocompleteSuggestion } from "@/lib/listings/types";
import { cn } from "@/lib/utils";


/** Desktop title row. Mobile body is this row plus the Search/Share/Save row. */
export const LISTING_SHEET_CHROME_ROW = "3.25rem";
/** Two-row sheet chrome body height (excludes safe-area; Host adds inset). */
export const LISTING_SHEET_CHROME_BODY = "7rem";

const SEARCH_PLACEHOLDER =
  "Search active or sold listings by MLS® #, address or neighbourhood";

function listingUrl(mlsNumber: string, path?: string) {
  const relative = path ?? `/listing/${mlsNumber}`;
  if (typeof window !== "undefined") {
    return `${window.location.origin}${relative}`;
  }
  return relative;
}

function useIsDesktopChrome() {
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return isDesktop;
}

/** Same social share menu as property cards / ShareListingButton — no OS share sheet. */
function SheetShareButton({
  mlsNumber,
  title,
  path,
}: {
  mlsNumber: string;
  title: string;
  path?: string;
}) {
  const siteName = useTenantDisplayName();
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!shareOpen) return;
    function onDoc(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        setShareOpen(false);
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setShareOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [shareOpen]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(listingUrl(mlsNumber, path));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors.
    }
  }

  function openNetwork(href: string) {
    window.open(href, "_blank", "noopener,noreferrer,width=600,height=560");
    setShareOpen(false);
  }

  const url = listingUrl(mlsNumber, path);
  const encoded = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(`${title} | ${siteName}`);

  return (
    <div ref={menuRef} className="relative flex-1">
      <button
        type="button"
        aria-label="Share property"
        aria-expanded={shareOpen}
        onClick={() => setShareOpen((open) => !open)}
        className="flex h-11 w-full flex-col items-center justify-center gap-0.5 rounded-lg text-white/95 transition active:bg-white/15 hover:bg-white/10"
      >
        <Share2 className="size-5" strokeWidth={2.1} aria-hidden />
        <span className="text-[10px] font-semibold tracking-wide">Share</span>
      </button>
      {shareOpen ? (
        <div className="absolute left-1/2 top-full z-[60] mt-1 w-48 -translate-x-1/2 overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-lg">
          <button
            type="button"
            onClick={() => void copyLink()}
            className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-medium text-ink hover:bg-mist"
          >
            {copied ? (
              <Check className="size-4 text-canopy" aria-hidden />
            ) : (
              <Link2 className="size-4 text-canopy" aria-hidden />
            )}
            {copied ? "Link copied" : "Copy link"}
          </button>
          <button
            type="button"
            onClick={() =>
              openNetwork(
                `https://www.facebook.com/sharer/sharer.php?u=${encoded}`,
              )
            }
            className="flex w-full px-3 py-2.5 text-left text-sm font-medium text-ink hover:bg-mist"
          >
            Facebook
          </button>
          <button
            type="button"
            onClick={() =>
              openNetwork(
                `https://twitter.com/intent/tweet?url=${encoded}&text=${encodedTitle}`,
              )
            }
            className="flex w-full px-3 py-2.5 text-left text-sm font-medium text-ink hover:bg-mist"
          >
            X
          </button>
          <button
            type="button"
            onClick={() =>
              openNetwork(
                `https://www.linkedin.com/sharing/share-offsite/?url=${encoded}`,
              )
            }
            className="flex w-full px-3 py-2.5 text-left text-sm font-medium text-ink hover:bg-mist"
          >
            LinkedIn
          </button>
          <button
            type="button"
            onClick={() =>
              openNetwork(`https://wa.me/?text=${encodedTitle}%20${encoded}`)
            }
            className="flex w-full px-3 py-2.5 text-left text-sm font-medium text-ink hover:bg-mist"
          >
            WhatsApp
          </button>
        </div>
      ) : null}
    </div>
  );
}

function SheetSaveButton({
  mlsNumber,
  callbackPath,
}: {
  mlsNumber: string;
  callbackPath: string;
}) {
  const { saved, pending, ready, toggle } = useSavedListingToggle({
    mlsNumber,
    authCallbackUrl: callbackPath,
  });

  return (
    <button
      type="button"
      disabled={pending || !mlsNumber || !ready}
      onClick={() => void toggle()}
      className={cn(
        "flex h-11 w-full flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-white/95 transition active:bg-white/15 hover:bg-white/10",
        saved && "text-white",
      )}
      aria-label={saved ? "Remove saved listing" : "Save listing"}
      aria-busy={pending || !ready}
    >
      <Heart
        className={cn("size-5", saved && "fill-white")}
        strokeWidth={2.1}
        aria-hidden
      />
      <span className="text-[10px] font-semibold tracking-wide">
        {saved ? "Saved" : "Save"}
      </span>
    </button>
  );
}

function useListingChromeSearchNav(onCloseSearch: () => void) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<AutocompleteSuggestion | null>(null);

  function leaveSheetForSearch(href: string, label: string) {
    pushLocalRecentSearch({ label, href });
    onCloseSearch();
    leaveListingSheetThenGo(href);
  }

  function goToSuggestion(suggestion: AutocompleteSuggestion) {
    setSelected(suggestion);
    setQuery(
      suggestion.city && suggestion.province
        ? `${suggestion.label}, ${suggestion.city}, ${suggestion.province}`
        : suggestion.label,
    );
    if (suggestion.type === "place" && !suggestion.action) {
      return;
    }
    if (suggestion.action === "near_me" && suggestion.href) {
      leaveSheetForSearch(suggestion.href, "Near me");
      return;
    }
    if (suggestion.mlsNumber) {
      const listingHref =
        suggestion.href ?? `/listing/${suggestion.mlsNumber}`;
      onCloseSearch();
      openListingSheet(listingHref);
      return;
    }
    if (suggestion.href?.startsWith("/listing/")) {
      onCloseSearch();
      openListingSheet(suggestion.href);
      return;
    }
    if (suggestion.href) {
      leaveSheetForSearch(suggestion.href, suggestion.label);
      return;
    }
    if (suggestion.lat != null && suggestion.lng != null) {
      const params = new URLSearchParams({
        transactionType: "SALE",
        lat: String(suggestion.lat),
        lng: String(suggestion.lng),
      });
      if (suggestion.city) params.set("city", suggestion.city);
      leaveSheetForSearch(`/search?${params.toString()}`, suggestion.label);
      return;
    }
    leaveSheetForSearch(
      `/search?transactionType=SALE&q=${encodeURIComponent(suggestion.label)}`,
      suggestion.label,
    );
  }

  async function onSearch(rawQuery?: string) {
    const q = (rawQuery ?? query).trim();
    if (!q) {
      leaveSheetForSearch("/search?transactionType=SALE", "Search");
      return;
    }
    if (selected?.mlsNumber && !rawQuery) {
      const listingHref =
        selected.href ?? `/listing/${selected.mlsNumber}`;
      onCloseSearch();
      openListingSheet(listingHref);
      return;
    }
    if (selected?.href?.startsWith("/listing/") && !rawQuery) {
      onCloseSearch();
      openListingSheet(selected.href);
      return;
    }
    if (selected?.href && !rawQuery) {
      leaveSheetForSearch(selected.href, selected.label);
      return;
    }
    if (selected?.lat != null && selected?.lng != null && !rawQuery) {
      const params = new URLSearchParams({
        transactionType: "SALE",
        lat: String(selected.lat),
        lng: String(selected.lng),
      });
      if (selected.city) params.set("city", selected.city);
      leaveSheetForSearch(`/search?${params.toString()}`, selected.label);
      return;
    }
    const routed = await routeFreeTextInventorySearch(q, {
      transactionType: "SALE",
    });
    if (routed.via === "listing" && routed.href.startsWith("/listing/")) {
      onCloseSearch();
      openListingSheet(routed.href);
      return;
    }
    leaveSheetForSearch(routed.href, q);
  }

  return {
    query,
    setQuery,
    setSelected,
    goToSuggestion,
    onSearch,
  };
}

function sheetPagerClass(signaturePortal: boolean, hideOnMobile: boolean) {
  return cn(
    signaturePortal
      ? "inline-flex h-9 items-center gap-1 rounded-full px-2 text-[11px] font-medium uppercase tracking-[0.18em] text-white/75 transition enabled:hover:bg-white/10 enabled:active:bg-white/15 disabled:cursor-not-allowed disabled:opacity-35"
      : "inline-flex h-10 items-center gap-0.5 rounded-lg px-1.5 text-sm font-semibold text-white transition enabled:hover:bg-white/10 enabled:active:bg-white/15 disabled:cursor-not-allowed disabled:opacity-35 md:px-2",
    hideOnMobile && "max-sm:hidden",
  );
}

/**
 * Listing overlay chrome — two rows:
 * 1) Listing[+count] | centered business mark | Back (if stack) + Close
 * 2) Desktop: full Search bar · Mobile: Search · Share · Save (expands to AC sheet)
 */
export function ListingSheetChrome({
  href,
  canBack,
  depth = 1,
  usePanel = false,
  loading = false,
  previousHref = null,
  nextHref = null,
}: {
  href: string | null;
  canBack: boolean;
  /** Stack size — shown as “Listing · N” when N > 1. */
  depth?: number;
  usePanel?: boolean;
  loading?: boolean;
  previousHref?: string | null;
  nextHref?: string | null;
}) {
  const tenantDisplayName = useTenantDisplayName();
  const brand = useTenantBrand();
  const highOctaneLockup =
    brand?.workspaceSlug === HIGH_OCTANE_STAGING_WORKSPACE_SLUG;
  const signaturePortal = isSignaturePortalTemplateId(brand?.templateId);
  const signatureDarkWordmark = signaturePortal
    ? signaturePortalWordmarkOnDarkSrc(brand?.workspaceSlug)
    : null;
  const signatureBusinessLogo =
    signaturePortal && !signatureDarkWordmark
      ? signaturePortalLogoDisplaySrc(brand?.logoUrl ?? null, brand?.version ?? 0)
      : null;
  const isDesktop = useIsDesktopChrome();
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const mlsNumber = href ? mlsNumberFromListingHref(href) : null;
  const callbackPath =
    href?.split("?")[0] ?? (mlsNumber ? `/listing/${mlsNumber}` : "/");
  const shareTitle = mlsNumber ? `MLS® ${mlsNumber}` : tenantDisplayName;

  const closeMobileSearch = useCallback(() => {
    setMobileSearchOpen(false);
  }, []);

  const onMobileSheetOpenChange = useCallback(
    (open: boolean) => {
      if (!open) closeMobileSearch();
    },
    [closeMobileSearch],
  );

  const mobileNav = useListingChromeSearchNav(closeMobileSearch);

  useEffect(() => {
    setListingSheetSearchOpen(mobileSearchOpen);
    return () => {
      if (isListingSheetSearchOpen()) setListingSheetSearchOpen(false);
    };
  }, [mobileSearchOpen]);

  useEffect(() => {
    return subscribeListingSheetSearchClose(() => {
      setMobileSearchOpen(false);
    });
  }, []);

  useEffect(() => {
    if (!mobileSearchOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileSearchOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileSearchOpen]);

  // Leaving mobile viewport while search is open should not leave Cap flag stuck.
  useEffect(() => {
    if (isDesktop && mobileSearchOpen) setMobileSearchOpen(false);
  }, [isDesktop, mobileSearchOpen]);

  const listingLabel = (() => {
    if (loading) return "Loading…";
    const noun = usePanel ? "Panel" : "Listing";
    if (depth > 1) return `${noun} · ${depth}`;
    return noun;
  })();

  const searchField = (
    nav: ReturnType<typeof useListingChromeSearchNav>,
    opts: {
      portalDesktop: boolean;
      autoOpenMobile?: boolean;
      mobileZ?: string;
      inputClassName?: string;
      className?: string;
      onMobileSheetOpenChange?: (open: boolean) => void;
    },
  ) => (
    <div data-search-bar className={cn("min-w-0 flex-1", opts.className)}>
      <LazyAddressAutocomplete
        minChars={1}
        transactionType="SALE"
        fillOnly
        placeholder={SEARCH_PLACEHOLDER}
        portalDesktopSuggestions={opts.portalDesktop}
        autoOpenMobileSheet={opts.autoOpenMobile}
        mobileSheetZClassName={opts.mobileZ}
        onMobileSheetOpenChange={opts.onMobileSheetOpenChange}
        inputClassName={
          opts.inputClassName ??
          "h-10 rounded-lg border-0 bg-white/95 pl-10 text-[15px] text-ink shadow-sm placeholder:text-ink/40 focus-visible:ring-2 focus-visible:ring-white/50"
        }
        onQueryChange={(value) => {
          nav.setQuery(value);
          nav.setSelected(null);
        }}
        onPlaceSelect={nav.goToSuggestion}
        onPlaceResolved={(place) => {
          nav.setSelected(place);
        }}
        onSearchSubmit={(q) => nav.onSearch(q)}
      />
    </div>
  );

  return (
    <header
      className="relative z-50 shrink-0 border-b border-white/15 bg-canopy text-white"
      style={{
        paddingTop: "env(safe-area-inset-top, 0px)",
      }}
    >
      {/*
        True screen-center brand (absolute), not flex-space between Listing/Close.
        Hidden while mobile search is expanded (AC sheet covers; chrome stays stable).
      */}
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 top-[env(safe-area-inset-top,0px)] z-[1] flex h-[3.25rem] items-center justify-center transition-opacity duration-200 ease-out",
          highOctaneLockup && "px-[5.75rem]",
          mobileSearchOpen ? "opacity-0" : "opacity-100",
        )}
        aria-hidden={mobileSearchOpen}
      >
        <div
          className={cn(
            "pointer-events-auto flex items-center",
            signatureDarkWordmark ? "gap-1.5 sm:gap-3" : "gap-1 sm:gap-3",
          )}
        >
          <button
            type="button"
            disabled={!previousHref}
            onClick={() => {
              if (previousHref) replaceListingSheet(previousHref);
            }}
            className={sheetPagerClass(signaturePortal, highOctaneLockup)}
            aria-label="Previous listing"
          >
            <ChevronLeft
              className={signaturePortal ? "size-4" : "size-5"}
              strokeWidth={2.2}
              aria-hidden
            />
            <span className="hidden sm:inline">Previous</span>
          </button>
          {highOctaneLockup ? (
            // Homepage speedometer lockup. Sized to sit between Listing and Close.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={HIGH_OCTANE_LOGO_URL}
              alt={tenantDisplayName}
              className="block max-w-full object-contain"
              style={{ width: 168, height: 26, flexShrink: 0 }}
            />
          ) : signatureDarkWordmark ? (
            <SignaturePortalDarkWordmark alt={tenantDisplayName} size="sheet" />
          ) : signatureBusinessLogo ? (
            <span className="inline-flex items-center rounded-md bg-[#F7F5F2] px-2 py-1 sm:px-2.5 sm:py-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element -- workspace branding URL */}
              <img
                src={signatureBusinessLogo}
                alt={tenantDisplayName}
                className="block h-6 w-auto max-w-[132px] object-contain sm:h-[30px] sm:max-w-[176px]"
              />
            </span>
          ) : (
            <span className="listing-wordmark font-display text-[1.7rem] font-semibold leading-none tracking-tight text-white sm:text-[1.85rem]">
              {tenantDisplayName}
            </span>
          )}
          <button
            type="button"
            disabled={!nextHref}
            onClick={() => {
              if (nextHref) replaceListingSheet(nextHref);
            }}
            className={sheetPagerClass(signaturePortal, highOctaneLockup)}
            aria-label="Next listing"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight
              className={signaturePortal ? "size-4" : "size-5"}
              strokeWidth={2.2}
              aria-hidden
            />
          </button>
        </div>
      </div>

      <div
        className={cn(
          "pointer-events-none relative z-[2] flex h-[3.25rem] items-center justify-between gap-1 px-1 transition-opacity duration-200 ease-out sm:px-2",
          mobileSearchOpen && "opacity-0",
        )}
      >
        <span
          className={cn(
            "pointer-events-auto min-w-0 max-w-[38%] truncate pl-2",
            signaturePortal
              ? "text-[11px] font-medium uppercase tracking-[0.2em] text-white/70"
              : "text-sm font-semibold tracking-wide text-white/90",
          )}
        >
          {listingLabel}
        </span>

        <div className="pointer-events-auto flex shrink-0 items-center justify-end">
          {canBack ? (
            <button
              type="button"
              onClick={() => backListingSheet()}
              className="inline-flex h-11 items-center justify-center gap-0.5 rounded-lg px-1.5 text-sm font-semibold text-white transition active:bg-white/15 hover:bg-white/10"
              aria-label="Back to previous listing"
            >
              <ChevronLeft className="size-5" strokeWidth={2.2} aria-hidden />
              Back
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => closeListingSheet()}
            className={cn(
              "inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2 transition active:bg-white/15 hover:bg-white/10",
              signaturePortal
                ? "text-[11px] font-medium uppercase tracking-[0.16em] text-white/80"
                : "text-sm font-semibold text-white",
            )}
            aria-label="Close listing"
          >
            <X className="size-5" strokeWidth={2.2} aria-hidden />
            Close
          </button>
        </div>
      </div>

      {/* Mobile collapsed: Search · Share · Save */}
      <div
        className={cn(
          "flex items-stretch gap-1 border-t border-white/12 bg-canopy-deep/25 px-2 py-1 transition-[opacity,transform] duration-200 ease-out md:hidden",
          mobileSearchOpen
            ? "pointer-events-none absolute inset-x-0 opacity-0"
            : "relative opacity-100",
        )}
      >
        <button
          type="button"
          onClick={() => setMobileSearchOpen(true)}
          className="flex h-11 min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-white/95 transition active:bg-white/15 hover:bg-white/10"
          aria-label="Open search"
          aria-expanded={mobileSearchOpen}
        >
          <Search className="size-5" strokeWidth={2.1} aria-hidden />
          <span className="text-[10px] font-semibold tracking-wide">Search</span>
        </button>
        {mlsNumber ? (
          <SheetShareButton
            mlsNumber={mlsNumber}
            title={shareTitle}
            path={callbackPath}
          />
        ) : (
          <div className="flex-1" aria-hidden />
        )}
        {mlsNumber ? (
          <SheetSaveButton mlsNumber={mlsNumber} callbackPath={callbackPath} />
        ) : (
          <div className="flex-1" aria-hidden />
        )}
      </div>

      {/*
        Mobile search mode: in-chrome back + field (matches reference proportions)
        while AddressAutocomplete mobile sheet provides suggestions (reuse).
      */}
      <div
        className={cn(
          "border-t border-white/12 bg-canopy-deep/25 transition-[opacity,transform] duration-200 ease-out md:hidden",
          mobileSearchOpen
            ? "relative flex items-center gap-1 px-2 py-1 opacity-100"
            : "pointer-events-none absolute inset-x-0 flex translate-y-1 items-center gap-1 px-2 py-1 opacity-0",
        )}
        aria-hidden={!mobileSearchOpen}
      >
        <button
          type="button"
          onClick={closeMobileSearch}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-white transition active:bg-white/15 hover:bg-white/10"
          aria-label="Close search"
        >
          <ChevronLeft className="size-5" strokeWidth={2.2} aria-hidden />
        </button>
        {mobileSearchOpen
          ? searchField(mobileNav, {
              portalDesktop: false,
              autoOpenMobile: true,
              mobileZ: "z-[220]",
              inputClassName:
                "h-11 rounded-md border-white/80 bg-white/95 pl-10 text-[15px] text-ink shadow-sm placeholder:text-ink/45 focus-visible:ring-2 focus-visible:ring-white/40",
              onMobileSheetOpenChange,
            })
          : null}
      </div>
    </header>
  );
}

/** CSS length for --listing-sheet-chrome-height. */
export function listingSheetChromeHeightVar(): string {
  return `calc(${LISTING_SHEET_CHROME_BODY} + env(safe-area-inset-top, 0px))`;
}
