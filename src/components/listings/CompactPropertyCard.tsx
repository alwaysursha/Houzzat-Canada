"use client";

import { ListingLink } from "@/components/listings/ListingLink";
import { ListingPhoto } from "@/components/listings/ListingPhoto";
import type { ListingCard as ListingCardData } from "@/lib/listings/types";
import {
  formatListingAddress,
  formatListingBedsLabel,
  formatListingTiming,
  isClosedListingStatus,
  listingStatusBadgeClass,
  listingStatusLabel,
  propertyTypeLabel,
  formatListPrice,
} from "@/lib/listings/constants";
import { listingPath } from "@/lib/listings/listing-path";
import { SoldForPrice } from "@/components/listings/SoldForPrice";
import { formatListingSqftLabel } from "@/lib/listings/facts";
import { cn } from "@/lib/utils";

export type CompactPropertyCardPresentation = "default" | "signature-portal";

function formatStat(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function buildStatsLine(listing: ListingCardData) {
  const parts: string[] = [propertyTypeLabel(listing.propertyType)];
  const isCommercial = listing.segment === "COMMERCIAL";

  if (!isCommercial) {
    parts.push(
      `${formatListingBedsLabel(listing)} bd`,
      `${formatStat(listing.baths)} ba`,
    );
  }
  const sqftLabel = formatListingSqftLabel({
    sqft: listing.sqft,
    livingAreaRange: listing.livingAreaRange,
    unit: "sqft",
  });
  if (sqftLabel) {
    parts.push(sqftLabel);
  } else if (listing.parkingSpaces > 0) {
    parts.push(`${listing.parkingSpaces} parking`);
  }

  return parts.join(" · ");
}

function compactCardSkin(presentation: CompactPropertyCardPresentation) {
  switch (presentation) {
    case "default":
      return {
        article:
          "border bg-ink shadow-[0_1px_0_rgba(20,32,28,0.06)]",
        articleActive: "border-canopy ring-2 ring-canopy/35",
        articleIdle: "border-white/10 hover:border-canopy/40",
        topGradient: "bg-gradient-to-b from-ink/45 via-ink/10 to-transparent",
        bottomGradient: "bg-gradient-to-t from-ink/90 via-ink/40 to-transparent",
        mls: "text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.85),0_0_12px_rgba(0,0,0,0.55)]",
        price: "text-white",
        timing: "text-white/80",
        street: "text-white",
        place: "text-white/80",
        divider: "border-white/20",
        stats: "text-white/90",
        brokerage: "text-white/70",
        overlayInk: "white" as const,
        showDemoBadge: false,
      };
    case "signature-portal":
      return {
        article:
          "border bg-[#142B42] shadow-[0_1px_0_rgba(20,43,66,0.12)]",
        articleActive: "border-[#D3B46D] ring-2 ring-[#D3B46D]/40",
        articleIdle: "border-[#D3B46D]/35 hover:border-[#D3B46D]/70",
        topGradient:
          "bg-gradient-to-b from-[#142B42]/55 via-[#142B42]/12 to-transparent",
        bottomGradient:
          "bg-gradient-to-t from-[#142B42]/94 via-[#142B42]/48 to-transparent",
        mls: "text-[#F7F5F2] [text-shadow:0_1px_2px_rgba(20,43,66,0.9),0_0_12px_rgba(20,43,66,0.55)]",
        price: "text-[#F7F5F2]",
        timing: "text-[#F7F5F2]/85",
        street: "text-[#F7F5F2]",
        place: "text-[#F7F5F2]/85",
        divider: "border-[#D3B46D]/45",
        stats: "text-[#F7F5F2]/92",
        brokerage: "text-[#F7F5F2]/75",
        overlayInk: "ivory" as const,
        showDemoBadge: true,
      };
    default: {
      const exhaustive: never = presentation;
      return exhaustive;
    }
  }
}

/**
 * compact-property-card — Concept B overlay poster.
 * Use for continuous related rails and other dense browsing strips.
 */
export function CompactPropertyCard({
  listing,
  className,
  active,
  onFocus,
  onOpen,
  lockReason = "sign-in",
  presentation = "default",
}: {
  listing: ListingCardData;
  className?: string;
  active?: boolean;
  onFocus?: () => void;
  /** When set, card opens this instead of navigating to the listing page. */
  onOpen?: () => void;
  /** Visitor vs verify-locked sold price gate copy. */
  lockReason?: "sign-in" | "verify";
  presentation?: CompactPropertyCardPresentation;
}) {
  const isClosed = isClosedListingStatus(listing.status);
  const showClosedPrice = isClosed && listing.soldPrice != null;
  const [street, cityLine] = formatListingAddress(listing);
  const place = listing.community
    ? `${listing.community}, ${listing.city}`
    : cityLine;
  const skin = compactCardSkin(presentation);

  return (
    <article
      data-compact-card
      data-compact-card-presentation={presentation}
      className={cn(
        "group relative h-[340px] w-full min-w-0 shrink-0 overflow-hidden rounded-[14px] transition duration-300 hover:-translate-y-0.5",
        skin.article,
        active ? skin.articleActive : skin.articleIdle,
        className,
      )}
    >
      <ListingLink
        href={listingPath(listing)}
        funnelPathClass="compact_card"
        className="absolute inset-0 block"
        aria-label={`${street}, ${place}`}
        onMouseEnter={onFocus}
        onFocus={onFocus}
        onClick={
          onOpen
            ? (event) => {
                event.preventDefault();
                onOpen();
              }
            : undefined
        }
      >
        {listing.primaryImageUrl ? (
          <ListingPhoto
            src={listing.primaryImageUrl}
            alt=""
            fill
            className="object-cover transition duration-500 group-hover:scale-[1.04]"
            sizes="(max-width: 640px) 100vw, (max-width: 768px) 50vw, 33vw"
          />
        ) : (
          <div className="absolute inset-0 bg-mist" />
        )}

        <div className={cn("absolute inset-0", skin.topGradient)} aria-hidden />
        <div
          className={cn("absolute inset-0", skin.bottomGradient)}
          aria-hidden
        />

        {skin.showDemoBadge ? (
          <div className="absolute left-3 top-3 flex max-w-[calc(100%-5.5rem)] flex-col items-start gap-1.5">
            {listing.isMock ? (
              <span className="rounded-md bg-amber px-2.5 py-1 text-xs font-bold tracking-wide text-white shadow-sm">
                Demo
              </span>
            ) : null}
            <span
              className={cn(
                "rounded-md px-2 py-1 text-xs font-bold uppercase tracking-wide shadow-md",
                listingStatusBadgeClass(listing.status),
              )}
            >
              {listingStatusLabel(listing.status, listing.transactionType)}
            </span>
          </div>
        ) : (
          <span
            className={cn(
              "absolute left-3 top-3 rounded-md px-2 py-1 text-xs font-bold uppercase tracking-wide shadow-md",
              listingStatusBadgeClass(listing.status),
            )}
          >
            {listingStatusLabel(listing.status, listing.transactionType)}
          </span>
        )}

        <div className="absolute right-3 top-3 flex flex-col items-end gap-1">
          <span
            className={cn(
              "text-xs font-semibold uppercase tracking-wide",
              skin.mls,
            )}
          >
            {listing.mlsNumber}
          </span>
          {listing.ownerTag ? (
            <span
              className={cn(
                "text-xs font-bold uppercase tracking-wide",
                skin.mls,
              )}
            >
              {listing.ownerTag}
            </span>
          ) : null}
        </div>

        <div className="absolute inset-x-0 bottom-0 space-y-1.5 p-3.5 pt-16">
          <div className="min-w-0">
            {isClosed ? (
              <SoldForPrice
                listPrice={listing.listPrice}
                soldPrice={listing.soldPrice}
                status={listing.status}
                transactionType={listing.transactionType}
                tone="dark"
                overlayInk={skin.overlayInk}
                locked={!showClosedPrice}
                lockReason={lockReason}
                size="md"
              />
            ) : (
              <p
                className={cn(
                  "text-[1.65rem] font-bold leading-none tracking-tight",
                  skin.price,
                )}
              >
                {formatListPrice(listing.listPrice, listing.transactionType)}
              </p>
            )}
          </div>

          <p className={cn("text-sm font-medium", skin.timing)}>
            {formatListingTiming(listing)}
          </p>

          <div className="min-w-0 space-y-1">
            <p
              className={cn(
                "truncate text-base font-semibold leading-snug",
                skin.street,
              )}
            >
              {street}
            </p>
            <p className={cn("truncate text-sm font-medium", skin.place)}>
              {place}
            </p>
          </div>

          <div className={cn("space-y-1.5 border-t pt-2", skin.divider)}>
            <p
              className={cn(
                "truncate text-sm font-medium tracking-wide",
                skin.stats,
              )}
            >
              {buildStatsLine(listing)}
            </p>
            {listing.brokerageName ? (
              <p
                className={cn(
                  "truncate text-xs font-medium leading-snug",
                  skin.brokerage,
                )}
              >
                {listing.brokerageName}
              </p>
            ) : null}
          </div>
        </div>
      </ListingLink>
    </article>
  );
}

export function CompactPropertyCardSkeleton({
  className,
  presentation = "default",
}: {
  className?: string;
  presentation?: CompactPropertyCardPresentation;
}) {
  const pulse =
    presentation === "signature-portal" ? "bg-[#142B42]/15" : "bg-mist";
  return (
    <div
      className={cn(
        "h-[340px] w-full min-w-0 shrink-0 animate-pulse rounded-[14px]",
        pulse,
        className,
      )}
      aria-hidden
    />
  );
}
