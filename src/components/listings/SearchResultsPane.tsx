"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import type { ListingCard as ListingCardData } from "@/lib/listings/types";
import { MlsDisclaimer } from "@/components/compliance/MlsDisclaimer";
import { SearchResultCard } from "@/components/listings/SearchResultCard";
import { SearchResultsHeading } from "@/components/listings/SearchResultsContext";
import { useTemplatePresentation } from "@/components/templates/TemplatePresentationProvider";
import {
  HIGH_OCTANE_COLLECTION_CONTACT_HREF,
  HIGH_OCTANE_COLLECTION_CONTACT_LABEL,
  HIGH_OCTANE_COLLECTION_EMPTY_BODY,
  HIGH_OCTANE_COLLECTION_EMPTY_TITLE,
} from "@/lib/tenancy/templates/high-octane-public-showcase";
import { cn } from "@/lib/utils";

export type SearchEmptyAction = {
  label: string;
  onClick: () => void;
  tone?: "default" | "primary";
};

export function SearchResultsPane({
  items,
  activeMls,
  onFocus,
  signedIn,
  hasClientAccess = signedIn,
  pending,
  horizontal,
  mobileFullWidth = false,
  title,
  countLabel,
  countHeadline,
  emphasizeCount = false,
  wideGrid = false,
  emptyHint,
  emptyActions,
  emptyPresentation = "default",
  headingTrailing,
  /** Reserve space so the fixed Chat FAB does not cover actions on narrow search. */
  mobileChatClearance = false,
}: {
  items: ListingCardData[];
  activeMls: string | null;
  onFocus: (mls: string) => void;
  /** Session present (save / account CTAs). */
  signedIn: boolean;
  /** VOW unlock — false for visitors and verify-locked. */
  hasClientAccess?: boolean;
  pending: boolean;
  /** Mobile split list: thumbnail beside the facts. */
  horizontal?: boolean;
  /** Mobile cards view: stacked full-width cards. */
  mobileFullWidth?: boolean;
  title: string;
  countLabel: string;
  countHeadline?: string;
  emphasizeCount?: boolean;
  /** Cards view on a wide screen: more than two columns when the pane is wide. */
  wideGrid?: boolean;
  emptyHint: string;
  /** Existing filter-adjustment actions when the result set is empty. */
  emptyActions?: SearchEmptyAction[];
  /** Collection empty state. The default presentation is unchanged. */
  emptyPresentation?: "default" | "royal" | "prestige";
  /** Desktop sort (and related) controls in the results heading. */
  headingTrailing?: ReactNode;
  mobileChatClearance?: boolean;
}) {
  const presentation = useTemplatePresentation();
  const quietCollection =
    emptyPresentation === "royal" && presentation.quietCollection === true;
  const prestigeEmpty = emptyPresentation === "prestige";
  return (
    <div
      className="search-results-pane h-full overflow-y-auto overscroll-contain bg-mist/50"
      style={{ containerType: "inline-size" }}
    >
      <style>{`
        @container (min-width: 40rem) {
          .search-result-grid:not(.search-result-grid-single) {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @container (min-width: 68rem) {
          .search-result-grid.search-result-grid-wide:not(.search-result-grid-single) {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }
        @container (min-width: 90rem) {
          .search-result-grid.search-result-grid-wide:not(.search-result-grid-single) {
            grid-template-columns: repeat(4, minmax(0, 1fr));
          }
        }
      `}</style>
      <SearchResultsHeading
        title={title}
        countLabel={countLabel}
        countHeadline={countHeadline}
        emphasizeCount={emphasizeCount}
        trailing={headingTrailing}
      />
      <div
        className={cn(
          "search-result-grid grid content-start items-start gap-3 p-3 pt-1.5 sm:gap-4 sm:p-4 sm:pt-2",
          (horizontal || mobileFullWidth) && "search-result-grid-single grid-cols-1",
          mobileFullWidth && "gap-2.5 px-2 pt-1 sm:gap-4 sm:px-4 sm:pt-2",
          wideGrid && "search-result-grid-wide",
        )}
        style={
          mobileChatClearance
            ? {
                // Chat FAB: bottom = nav + 4.75rem, size-11 (+ gap) — keep last cards clear.
                paddingBottom:
                  "calc(var(--mobile-bottom-nav, 0px) + 4.75rem + 2.75rem + 0.75rem)",
              }
            : undefined
        }
      >
        {items.map((listing) => (
          <SearchResultCard
            key={listing.mlsNumber}
            listing={listing}
            active={listing.mlsNumber === activeMls}
            onFocus={() => onFocus(listing.mlsNumber)}
            horizontal={horizontal}
            mobileFullWidth={mobileFullWidth}
            lockedPreview={!hasClientAccess && listing.status !== "ACTIVE"}
          />
        ))}
        {items.length === 0 && pending && emptyPresentation === "royal" ? (
          <p className="col-span-full px-6 py-12 text-center text-[15px] text-[#6d6458]">
            Loading listings
          </p>
        ) : null}
        {items.length === 0 && pending && prestigeEmpty ? (
          <div className="col-span-full grid gap-3" aria-hidden>
            {[0, 1, 2].map((slot) => (
              <div key={slot} className="prestige-search-skeleton animate-pulse">
                <div className="prestige-search-skeleton-block aspect-[3/2] w-full" />
                <div className="space-y-2 p-3">
                  <div className="prestige-search-skeleton-block h-6 w-36" />
                  <div className="prestige-search-skeleton-block h-4 w-52" />
                  <div className="prestige-search-skeleton-block h-3.5 w-40" />
                </div>
              </div>
            ))}
          </div>
        ) : null}
        {items.length === 0 && !pending ? (
          <div
            className={cn(
              "col-span-full mx-auto max-w-md px-3 py-8 text-center sm:py-10",
              emptyPresentation === "royal" &&
                "max-w-lg border border-[#e6dccb] bg-[#fffdf8] px-6 py-12",
              prestigeEmpty &&
                "mt-24 max-w-lg border border-[rgba(242,238,230,0.16)] bg-[#111114] px-6 py-10",
            )}
          >
            <p
              className={cn(
                "text-base font-semibold tracking-tight text-ink/80",
                emptyPresentation === "royal" &&
                  "text-3xl font-normal tracking-[-0.03em] text-[#071629]",
                prestigeEmpty &&
                  "text-[2rem] font-normal tracking-[-0.02em] text-[#f2eee6]",
              )}
              style={
                emptyPresentation === "royal"
                  ? { fontFamily: "var(--font-rc-serif), Georgia, serif" }
                  : prestigeEmpty
                    ? { fontFamily: '"Prestige Instrument Serif", Georgia, serif' }
                    : undefined
              }
            >
              {quietCollection
                ? HIGH_OCTANE_COLLECTION_EMPTY_TITLE
                : emptyPresentation === "royal"
                  ? "The collection is quiet."
                  : "No listings match this search."}
            </p>
            <p
              className={cn(
                "mt-1.5 text-sm leading-relaxed text-ink/45",
                emptyPresentation === "royal" && "mt-3 text-[15px] leading-7 text-[#6d6458]",
                prestigeEmpty && "mt-3 text-[15px] leading-7 text-[#d9d3c7]",
              )}
            >
              {quietCollection
                ? HIGH_OCTANE_COLLECTION_EMPTY_BODY
                : emptyPresentation === "royal"
                  ? "No homes are published for this search yet. Listing inventory appears only after an authorized source is connected."
                  : emptyHint}
            </p>
            {quietCollection ? (
              <Link
                href={HIGH_OCTANE_COLLECTION_CONTACT_HREF}
                className="mt-5 inline-flex h-12 items-center justify-center bg-[#071629] px-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#c8a66a] hover:bg-[#0b1f3a]"
              >
                {HIGH_OCTANE_COLLECTION_CONTACT_LABEL}
              </Link>
            ) : null}
            {!quietCollection && emptyActions && emptyActions.length > 0 ? (
              <div className="mt-4 flex flex-col items-stretch gap-2 sm:mt-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center">
                {emptyActions.map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    onClick={action.onClick}
                    className={cn(
                      "inline-flex h-10 items-center justify-center rounded-full px-3.5 text-xs font-semibold transition sm:h-9",
                      emptyPresentation === "royal" &&
                        "h-12 rounded-none px-4 text-[11px] uppercase tracking-[0.14em]",
                      prestigeEmpty && "h-11 rounded-none px-4 text-[13px]",
                      action.tone === "primary"
                        ? emptyPresentation === "royal"
                          ? "bg-[#071629] text-[#c8a66a] hover:bg-[#0b1f3a]"
                          : prestigeEmpty
                            ? "bg-[#c9a86a] text-[#060607] hover:bg-[#d4b57a]"
                            : "bg-canopy text-white shadow-sm hover:bg-canopy/90"
                        : emptyPresentation === "royal"
                          ? "border border-[#e6dccb] bg-white text-[#071629] hover:border-[#c8a66a]"
                          : prestigeEmpty
                            ? "border border-[rgba(242,238,230,0.22)] bg-transparent text-[#f2eee6] hover:border-[#c9a86a]"
                            : "border border-line/90 bg-surface text-ink/70 hover:border-canopy/35 hover:text-ink",
                    )}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {prestigeEmpty ? (
        <div className="prestige-search-disclaimer-slot px-4 pb-8 pt-6">
          <MlsDisclaimer className="prestige-search-disclaimer border-0 bg-transparent px-0 py-0 shadow-none" />
        </div>
      ) : null}
    </div>
  );
}
