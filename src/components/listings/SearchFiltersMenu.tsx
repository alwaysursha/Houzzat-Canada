"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type { PropertyType } from "@prisma/client";
import {
  Check,
  ChevronDown,
  ListFilter,
  Loader2,
  RotateCcw,
  X,
} from "lucide-react";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { usePrestigeCollectionSearchSkin } from "@/components/templates/prestige-collection/use-prestige-search-skin";
import { browserCaptureIntentStore } from "@/components/auth/capture-intent-browser";
import { useSiteAlert } from "@/components/feedback/SiteAlertProvider";
import {
  countActiveSearchFilters,
  type SearchFilters,
  type SearchStatusOption,
} from "@/components/listings/SearchFilterChips";
import {
  StructuredCityField,
  type StructuredCityFieldHandle,
} from "@/components/listings/StructuredCityField";
import { UpdateSavedSearchDialog } from "@/components/listings/UpdateSavedSearchDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { propertyTypeLabel } from "@/lib/listings/constants";
import { openGuestSaveSearchIntent } from "@/lib/auth/save-search-intent";
import { savePrimarySearch } from "@/lib/listings/save-primary-search";
import {
  savedSearchDisplayName,
  searchFiltersToListingParams,
  searchFiltersToSavedQuery,
} from "@/lib/listings/saved-search-query";
import { planSavedSearchApplyUi } from "@/lib/listings/saved-search-confirm-flow";
import { rebaseFilterDraftPreservingEdits } from "@/lib/listings/search-state";
import { SITE_MESSAGES } from "@/lib/site-messages";
import { useFlyoutFixedStyle } from "@/lib/use-flyout-fixed-style";
import { cn } from "@/lib/utils";

const RESIDENTIAL_TYPES: PropertyType[] = [
  "DETACHED",
  "SEMI_DETACHED",
  "TOWNHOUSE",
  "CONDO_APT",
  "CONDO_TOWNHOUSE",
  "MULTIPLEX",
  "VACANT_LAND",
  "OTHER",
];

const COMMERCIAL_TYPES: PropertyType[] = [
  "OFFICE",
  "RETAIL",
  "INDUSTRIAL",
  "MIXED_USE",
  "OTHER",
];

const SALE_PRICE_PRESETS = [
  { label: "Any", min: "", max: "" },
  { label: "Under $750k", min: "", max: "750000" },
  { label: "$750k–$1.2M", min: "750000", max: "1200000" },
  { label: "$1.2M–$2M", min: "1200000", max: "2000000" },
  { label: "$2M+", min: "2000000", max: "" },
];

const LEASE_PRICE_PRESETS = [
  { label: "Any", min: "", max: "" },
  { label: "Under $2.5k", min: "", max: "2500" },
  { label: "$2.5k–$4k", min: "2500", max: "4000" },
  { label: "$4k–$6k", min: "4000", max: "6000" },
  { label: "$6k+", min: "6000", max: "" },
];

function ChipRow({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex min-w-0 flex-wrap gap-1.5">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={cn(
            "max-w-full truncate rounded-full px-3 py-1.5 text-xs font-semibold transition",
            value === opt.value
              ? "bg-canopy text-white"
              : "bg-mist text-ink/70 hover:bg-line/60",
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 space-y-2.5 border-b border-line/50 pb-4 last:border-b-0 last:pb-0">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink/40">
        {title}
      </h3>
      {children}
    </section>
  );
}

export function SearchFiltersMenu({
  filters,
  onChange,
  cities,
  onCitiesChange,
  onCommitFilters,
  onResetFilters,
  onDraftOpen,
  onDraftCancel,
  resultCount,
  resultNoun = "homes",
  signedIn,
  previewExtras,
  searchCallbackPath,
  hidePlaceChip = false,
}: {
  filters: SearchFilters;
  onChange: (next: SearchFilters) => void;
  cities: string[];
  onCitiesChange: (next: string[]) => void;
  /** Atomic Apply: filters + cities in one URL sync (preferred). */
  onCommitFilters?: (next: SearchFilters, cities: string[]) => void;
  onResetFilters: () => void;
  /**
   * Canonical draft lifecycle (Stage 2B-1). Compatibility: local draft state
   * remains for preview/UI until Menu reads SearchState.draft directly.
   */
  onDraftOpen?: () => void;
  onDraftCancel?: () => void;
  resultCount: number;
  resultNoun?: string;
  signedIn: boolean;
  searchCallbackPath: (filters: SearchFilters, cities?: string[]) => string;
  previewExtras?: {
    cities?: string;
    communities?: string;
    q?: string;
    west?: number;
    south?: number;
    east?: number;
    north?: number;
  };
  /** Location lives in the search field; do not repeat it as a chip. */
  hidePlaceChip?: boolean;
}) {
  const { openAuth } = useAuthModal();
  const { toast } = useSiteAlert();
  const prestigeSearch = usePrestigeCollectionSearchSkin();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [draft, setDraft] = useState(filters);
  const [draftCities, setDraftCities] = useState(cities);
  const [draftTotal, setDraftTotal] = useState(resultCount);
  const [draftPending, setDraftPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const cityFieldRef = useRef<StructuredCityFieldHandle>(null);
  /** Cities prepared on Apply — confirm runs after the flyout unmounts the field. */
  const applyCitiesRef = useRef(draftCities);
  /** Committed snapshot at draft open / last rebase base (local adapter). */
  const draftBaseRef = useRef({ filters, cities });
  const draftSessionRef = useRef(false);
  const draftRef = useRef(draft);
  const draftCitiesRef = useRef(draftCities);
  const onDraftOpenRef = useRef(onDraftOpen);
  const onDraftCancelRef = useRef(onDraftCancel);
  draftRef.current = draft;
  draftCitiesRef.current = draftCities;
  onDraftOpenRef.current = onDraftOpen;
  onDraftCancelRef.current = onDraftCancel;
  const resultCountRef = useRef(resultCount);
  resultCountRef.current = resultCount;
  const id = useId();
  const flyoutStyle = useFlyoutFixedStyle(open, buttonRef, 480, {
    lockHeight: true,
  });
  const activeCount =
    countActiveSearchFilters({ ...filters, city: "" }) +
    cities.filter((city) => city.trim()).length;
  const isLease = draft.transactionType === "LEASE";
  const pricePresets = isLease ? LEASE_PRICE_PRESETS : SALE_PRICE_PRESETS;
  const typeOptions =
    draft.segment === "COMMERCIAL" ? COMMERCIAL_TYPES : RESIDENTIAL_TYPES;
  const statusOptions: { value: SearchStatusOption; label: string }[] = isLease
    ? [
        { value: "ACTIVE", label: "For lease" },
        { value: "SOLD_CONDITIONAL", label: "Leased conditional" },
        { value: "LEASED", label: "Leased" },
        { value: "UNLISTED", label: "Unlisted" },
      ]
    : [
        { value: "ACTIVE", label: "For sale" },
        { value: "SOLD_CONDITIONAL", label: "Sold conditional" },
        { value: "SOLD", label: "Sold" },
        { value: "UNLISTED", label: "Unlisted" },
      ];

  useEffect(() => {
    setMounted(true);
  }, []);

  // OPEN_FILTERS / CANCEL_FILTERS + live-commit rebase of local UI draft.
  // resultCount is excluded — preview totals must not wipe in-progress edits.
  useEffect(() => {
    if (!open) {
      if (draftSessionRef.current) {
        draftSessionRef.current = false;
        onDraftCancelRef.current?.();
      }
      return;
    }
    if (!draftSessionRef.current) {
      draftSessionRef.current = true;
      draftBaseRef.current = { filters, cities };
      setDraft(filters);
      setDraftCities(cities);
      applyCitiesRef.current = cities;
      setDraftTotal(resultCountRef.current);
      onDraftOpenRef.current?.();
      return;
    }
    const rebased = rebaseFilterDraftPreservingEdits(
      draftBaseRef.current,
      { filters: draftRef.current, cities: draftCitiesRef.current },
      { filters, cities },
    );
    draftBaseRef.current = { filters, cities };
    setDraft(rebased.filters);
    setDraftCities(rebased.cities);
    applyCitiesRef.current = rebased.cities;
  }, [open, filters, cities]);

  useEffect(() => {
    if (!open) return;
    function onDoc(event: MouseEvent) {
      const target = event.target as Node;
      if (
        rootRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !confirmOpen) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, confirmOpen]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setDraftPending(true);
    const timer = window.setTimeout(async () => {
      try {
        const qs = searchFiltersToListingParams(draft, {
          communities: previewExtras?.communities,
          q: previewExtras?.q,
          west: previewExtras?.west,
          south: previewExtras?.south,
          east: previewExtras?.east,
          north: previewExtras?.north,
          // Draft cities only — never preview against live URL cities.
          cities:
            draftCities.length > 0 ? draftCities.join("|") : undefined,
          limit: 1,
        });
        const res = await fetch(`/api/listings/search?${qs}`);
        const data = (await res.json()) as { total?: number };
        if (!cancelled) setDraftTotal(data.total ?? 0);
      } catch {
        if (!cancelled) setDraftTotal(resultCount);
      } finally {
        if (!cancelled) setDraftPending(false);
      }
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, draft, draftCities, previewExtras, resultCount]);

  function flushDraftCities(): string[] | null {
    if (!cityFieldRef.current) {
      return applyCitiesRef.current;
    }
    const flushed = cityFieldRef.current.flush();
    if (!flushed.ok) return null;
    applyCitiesRef.current = flushed.cities;
    if (
      flushed.cities.length !== draftCities.length ||
      flushed.cities.some((city, index) => city !== draftCities[index])
    ) {
      setDraftCities(flushed.cities);
    }
    return flushed.cities;
  }

  function commitDraft(nextCities: string[]) {
    const next = { ...draft, city: "" };
    if (onCommitFilters) {
      onCommitFilters(next, nextCities);
      return;
    }
    onChange(next);
    onCitiesChange(nextCities);
  }

  async function persist(confirmReplace: boolean, nextCities: string[]) {
    const placeExtras = { cities: nextCities };
    if (!signedIn) {
      const callbackPath = searchCallbackPath(draft, nextCities);
      const opened = openGuestSaveSearchIntent({
        callbackPath,
        host: window.location.hostname,
        now: Date.now(),
        store: browserCaptureIntentStore(),
        openAuth,
      });
      if (!opened.ok) {
        openAuth({ mode: "sign-in", callbackUrl: callbackPath });
      }
      toast({
        message: "Sign in to save this search to your buyer profile.",
        tone: "info",
      });
      return false;
    }
    setSaving(true);
    const outcome = await savePrimarySearch({
      name: savedSearchDisplayName(draft, placeExtras),
      query: searchFiltersToSavedQuery(draft, placeExtras),
      confirmReplace,
    });
    setSaving(false);

    if (outcome.status === "auth") {
      openAuth({
        mode: "sign-in",
        callbackUrl: searchCallbackPath(draft, nextCities),
      });
      return false;
    }
    if (outcome.status === "error") {
      toast({
        message: outcome.message || SITE_MESSAGES.genericErrorToast,
        tone: "error",
      });
      return false;
    }
    const plan = planSavedSearchApplyUi(outcome.status);
    if (plan.openConfirm) {
      setConfirmOpen(true);
      setOpen(false);
      return false;
    }
    if (plan.toastSuccess) {
      toast({
        message: confirmReplace
          ? "Primary search updated. Previous search kept as secondary."
          : "Search saved to your buyer profile.",
        tone: "success",
      });
    }
    return plan.closeFilters;
  }

  async function applyAndSave() {
    const nextCities = flushDraftCities();
    if (nextCities == null) return;
    applyCitiesRef.current = nextCities;
    commitDraft(nextCities);
    const ok = await persist(false, nextCities);
    if (ok) {
      setOpen(false);
      setConfirmOpen(false);
    }
  }

  async function confirmUpdate() {
    const nextCities = flushDraftCities();
    if (nextCities == null) return;
    applyCitiesRef.current = nextCities;
    commitDraft(nextCities);
    const ok = await persist(true, nextCities);
    if (ok) {
      setConfirmOpen(false);
      setOpen(false);
    }
  }

  const panel =
    open && flyoutStyle ? (
      <div
        ref={menuRef}
        role="dialog"
        aria-labelledby={id}
        data-search-filters-flyout=""
        data-prestige-search={prestigeSearch ? "" : undefined}
        style={flyoutStyle}
        className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-line/80 bg-surface shadow-[0_12px_40px_rgba(20,32,28,0.12)]"
      >
        <div
          className="flex shrink-0 items-center justify-between gap-2 border-b border-line/70 py-3.5"
          style={{ paddingLeft: "1.25rem", paddingRight: "1.25rem" }}
        >
          <div className="min-w-0">
            <p id={id} className="text-sm font-semibold tracking-tight text-ink">
              More filters
            </p>
            <p className="mt-0.5 text-[11px] text-ink/45">
              Buy / Rent stays in the toolbar · Apply saves to your profile
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-ink/50 transition hover:bg-mist hover:text-danger"
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Reset
            </button>
            <button
              type="button"
              aria-label="Close filters"
              onClick={() => setOpen(false)}
              className="rounded-full p-1.5 text-ink/40 transition hover:bg-mist hover:text-ink"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </div>

        <div
          className="min-h-0 min-w-0 flex-1 space-y-5 overflow-x-hidden overflow-y-auto overscroll-contain py-4"
          style={{ paddingLeft: "1.25rem", paddingRight: "1.25rem" }}
        >
          <Section title="Residential / Commercial">
            <ChipRow
              value={draft.segment}
              options={[
                { value: "RESIDENTIAL", label: "Residential" },
                { value: "COMMERCIAL", label: "Commercial" },
                { value: "ALL", label: "All" },
              ]}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  segment: v as SearchFilters["segment"],
                  minBeds: v === "COMMERCIAL" ? "" : draft.minBeds,
                  minBaths: v === "COMMERCIAL" ? "" : draft.minBaths,
                  propertyTypes: [],
                })
              }
            />
          </Section>

          <Section title="Location">
            <div className="min-w-0 space-y-3">
              <StructuredCityField
                ref={cityFieldRef}
                cities={draftCities}
                onCitiesChange={setDraftCities}
              />
              <label className="block min-w-0 space-y-1.5 text-xs font-semibold uppercase tracking-wide text-ink/40">
                Community
                <Input
                  value={draft.community}
                  onChange={(e) =>
                    setDraft({ ...draft, community: e.target.value })
                  }
                  placeholder="The Beaches"
                  className="h-9 border-line/80 font-normal normal-case tracking-normal shadow-none focus-visible:border-canopy/40 focus-visible:ring-canopy/15"
                />
              </label>
            </div>
          </Section>

          <Section title={isLease ? "Monthly rent" : "List price"}>
            <ChipRow
              value={`${draft.minPrice}|${draft.maxPrice}`}
              options={pricePresets.map((p) => ({
                value: `${p.min}|${p.max}`,
                label: p.label,
              }))}
              onChange={(v) => {
                const [min, max] = v.split("|");
                setDraft({
                  ...draft,
                  minPrice: min ?? "",
                  maxPrice: max ?? "",
                });
              }}
            />
            <div className="grid grid-cols-2 gap-2">
              <Input
                inputMode="numeric"
                placeholder="Min"
                value={draft.minPrice}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    minPrice: e.target.value.replace(/\D/g, ""),
                  })
                }
              />
              <Input
                inputMode="numeric"
                placeholder="Max"
                value={draft.maxPrice}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    maxPrice: e.target.value.replace(/\D/g, ""),
                  })
                }
              />
            </div>
          </Section>

          <Section title="Beds">
            <ChipRow
              value={draft.minBeds || ""}
              options={[
                { value: "", label: "Any" },
                { value: "1", label: "1+" },
                { value: "2", label: "2+" },
                { value: "3", label: "3+" },
                { value: "4", label: "4+" },
                { value: "5", label: "5+" },
              ]}
              onChange={(v) => setDraft({ ...draft, minBeds: v })}
            />
          </Section>

          <Section title="Baths">
            <ChipRow
              value={draft.minBaths || ""}
              options={[
                { value: "", label: "Any" },
                { value: "1", label: "1+" },
                { value: "2", label: "2+" },
                { value: "3", label: "3+" },
                { value: "4", label: "4+" },
              ]}
              onChange={(v) => setDraft({ ...draft, minBaths: v })}
            />
          </Section>

          <Section title="Home type">
            <div className="flex min-w-0 flex-wrap gap-1.5">
              {typeOptions.map((type) => {
                const selected = draft.propertyTypes.includes(type);
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      const next = selected
                        ? draft.propertyTypes.filter((t) => t !== type)
                        : [...draft.propertyTypes, type];
                      setDraft({ ...draft, propertyTypes: next });
                    }}
                    className={cn(
                      "inline-flex max-w-full items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition",
                      selected
                        ? "bg-canopy text-white"
                        : "bg-mist text-ink/70 hover:bg-line/60",
                    )}
                  >
                    {selected ? <Check className="size-3 shrink-0" aria-hidden /> : null}
                    <span className="truncate">{propertyTypeLabel(type)}</span>
                  </button>
                );
              })}
            </div>
          </Section>

          <Section title="Status">
            <div className="flex min-w-0 flex-wrap gap-1.5">
              {statusOptions.map((opt) => {
                const selected = draft.statuses.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      if (selected) {
                        if (draft.statuses.length === 1) return;
                        setDraft({
                          ...draft,
                          statuses: draft.statuses.filter(
                            (s) => s !== opt.value,
                          ),
                        });
                        return;
                      }
                      setDraft({
                        ...draft,
                        statuses: [...draft.statuses, opt.value],
                      });
                    }}
                    className={cn(
                      "inline-flex max-w-full items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition",
                      selected
                        ? "bg-canopy text-white"
                        : "bg-mist text-ink/70 hover:bg-line/60",
                    )}
                  >
                    {selected ? <Check className="size-3 shrink-0" aria-hidden /> : null}
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
            {!isLease ? (
              <label className="mt-1 flex cursor-pointer items-center gap-2 text-sm text-ink/75">
                <input
                  type="checkbox"
                  checked={draft.openHouseOnly}
                  onChange={(e) =>
                    setDraft({ ...draft, openHouseOnly: e.target.checked })
                  }
                />
                Open houses only
              </label>
            ) : null}
          </Section>

        </div>

        <div
          data-search-filters-apply=""
          className="shrink-0 border-t border-line/70 bg-mist/40 py-3.5"
          style={{ paddingLeft: "1.25rem", paddingRight: "1.25rem" }}
        >
          <Button
            type="button"
            className="h-11 w-full gap-2"
            disabled={saving}
            onClick={() => void applyAndSave()}
          >
            {saving || draftPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : null}
            {saving ? (
              "Saving…"
            ) : (
              <>
                Apply ·{" "}
                <span className="tabular-nums">
                  {draftTotal.toLocaleString("en-CA")}
                </span>{" "}
                {resultNoun}
              </>
            )}
          </Button>
          <p className="mt-2 text-center text-[11px] text-ink/45">
            Applies filters and saves to your buyer profile for alerts
          </p>
        </div>
      </div>
    ) : null;

  return (
    <>
      <div className="relative flex flex-wrap items-center gap-2" ref={rootRef}>
        {!hidePlaceChip && (filters.city || filters.community) ? (
          <button
            type="button"
            title="Clear location"
            onClick={() => onChange({ ...filters, city: "", community: "" })}
            className="inline-flex h-9 max-w-[14rem] items-center gap-1.5 rounded-full border border-canopy/35 bg-canopy/10 px-3 text-xs font-semibold text-canopy transition hover:bg-canopy/15"
          >
            <span className="truncate">
              {filters.community
                ? `${filters.community}, ${filters.city || "ON"}`
                : filters.city}
            </span>
            <X className="size-3.5 shrink-0 opacity-70" aria-hidden />
          </button>
        ) : null}
        <button
          ref={buttonRef}
          type="button"
          id={`${id}-trigger`}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold shadow-[0_1px_2px_rgba(20,32,28,0.03)] transition",
            activeCount > 0 || open
              ? "border-canopy/45 bg-canopy/10 text-canopy"
              : "border-line/90 bg-surface text-ink/75 hover:border-canopy/35",
          )}
        >
          <ListFilter className="size-3.5" aria-hidden />
          Filters
          {activeCount > 0 ? (
            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-canopy px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
              {activeCount}
            </span>
          ) : null}
          <ChevronDown className="size-3.5 opacity-60" aria-hidden />
        </button>
      </div>
      {mounted && panel ? createPortal(panel, document.body) : null}
      <UpdateSavedSearchDialog
        open={confirmOpen}
        pending={saving}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmUpdate()}
      />
    </>
  );
}
