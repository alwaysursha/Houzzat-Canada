"use client";

import { useLoginAgainLabel } from "@/components/auth/useLoginAgainLabel";
import {
  closedPriceAccentClass,
  closedPriceLabel,
  formatListPrice,
  listingStatusBadgeClass,
} from "@/lib/listings/constants";
import type { ListingStatus, ListingTransactionType } from "@prisma/client";
import { cn } from "@/lib/utils";

type SoldForPriceProps = {
  listPrice: number;
  soldPrice: number | null;
  status: ListingStatus;
  transactionType: ListingTransactionType | string;
  /** Dark photo overlays vs light cards / detail pages. */
  tone?: "dark" | "light";
  /** Overlay asking and lock copy on dark photo cards. */
  overlayInk?: "white" | "ivory";
  /** Locked for guests / verify-locked — show gate hint instead of sold price. */
  locked?: boolean;
  /**
   * Why the price is locked.
   * sign-in → “Sign in required” / “Login again required”; verify → email verify.
   */
  lockReason?: "sign-in" | "verify";
  className?: string;
  size?: "sm" | "md" | "lg";
};

function closedOverlayBadgeStatus(
  status: ListingStatus,
  transactionType: ListingTransactionType | string,
): ListingStatus {
  if (status === "LEASED" || transactionType === "LEASE") return "LEASED";
  return "SOLD";
}

/**
 * Closed listing price block: struck asking price + “Sold For:” / “Leased For:”.
 * Light cards keep the existing red text treatment. Dark photograph overlays
 * place the closed price in a status-coloured badge.
 */
export function SoldForPrice({
  listPrice,
  soldPrice,
  status,
  transactionType,
  tone = "light",
  overlayInk = "white",
  locked = false,
  lockReason = "sign-in",
  className,
  size = "md",
}: SoldForPriceProps) {
  const loginAgainLabel = useLoginAgainLabel("Sign in");
  const isLease = status === "LEASED" || transactionType === "LEASE";
  const closedLabel = closedPriceLabel(status, transactionType);
  const forLabel = isLease ? "Leased For" : "Sold For";
  const askingLabel = isLease ? "Asking rent" : "Asking";
  const soldAccent = closedPriceAccentClass(status, transactionType, tone);
  const lockedHint =
    lockReason === "verify"
      ? "Email verification required"
      : `${loginAgainLabel} required`;

  const askingClass =
    size === "lg"
      ? "text-base sm:text-lg"
      : size === "sm"
        ? "text-xs"
        : "text-sm";
  const soldLabelClass =
    size === "lg"
      ? "text-sm sm:text-base"
      : size === "sm"
        ? "text-[11px]"
        : "text-xs";
  const soldPriceClass =
    size === "lg"
      ? "text-3xl sm:text-4xl"
      : size === "sm"
        ? "text-base"
        : "text-xl";

  if (tone === "dark") {
    const askingInk =
      overlayInk === "ivory" ? "text-[#F7F5F2]/80" : "text-white/70";
    const struckInk =
      overlayInk === "ivory"
        ? "font-semibold text-[#F7F5F2]/60 line-through decoration-[#F7F5F2]/45 decoration-2"
        : "font-semibold text-white/55 line-through decoration-white/45 decoration-2";
    const overlayLabelClass =
      size === "lg"
        ? "text-xs sm:text-sm"
        : size === "sm"
          ? "text-[10px]"
          : "text-[11px]";
    const overlayPriceClass =
      size === "lg"
        ? "text-2xl sm:text-3xl"
        : size === "sm"
          ? "text-sm"
          : "text-lg";
    const badgeClass = listingStatusBadgeClass(
      closedOverlayBadgeStatus(status, transactionType),
    );
    return (
      <div className={cn("min-w-0 space-y-1", className)}>
        <p className={cn("max-w-full font-medium", askingInk, askingClass)}>
          <span className="mr-1.5">{askingLabel}</span>
          <span className={struckInk}>
            {formatListPrice(listPrice, transactionType)}
          </span>
        </p>
        {locked || soldPrice == null ? (
          <p
            className={cn(
              "inline-flex max-w-full min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 rounded-md px-2 py-1 font-semibold text-white shadow-md",
              overlayLabelClass,
              badgeClass,
            )}
          >
            <span className="uppercase tracking-wide">{forLabel}</span>
            <span className="min-w-0 font-medium normal-case tracking-normal">
              {lockedHint}
            </span>
          </p>
        ) : (
          <p
            className={cn(
              "inline-flex max-w-full min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 rounded-md px-2 py-1 leading-none text-white shadow-md",
              badgeClass,
            )}
          >
            <span
              className={cn(
                "shrink-0 font-semibold uppercase tracking-wide",
                overlayLabelClass,
              )}
            >
              {forLabel}
            </span>
            <span
              className={cn(
                "min-w-0 break-words font-bold tracking-tight",
                overlayPriceClass,
              )}
            >
              {formatListPrice(soldPrice, transactionType)}
            </span>
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={cn("min-w-0 space-y-1", className)}>
      <p className={cn("font-medium text-ink/60", askingClass)}>
        <span className="mr-1.5">{askingLabel}</span>
        <span className="font-semibold text-ink/45 line-through decoration-ink/35 decoration-2">
          {formatListPrice(listPrice, transactionType)}
        </span>
      </p>
      {locked || soldPrice == null ? (
        <p className={cn("font-semibold text-ink/55", soldLabelClass)}>
          {forLabel}:{" "}
          <span className="text-ink/40">{lockedHint}</span>
        </p>
      ) : (
        <p className="leading-none">
          <span
            className={cn(
              "mr-2 font-semibold uppercase tracking-[0.08em]",
              soldLabelClass,
              soldAccent,
            )}
          >
            {forLabel}
          </span>
          <span
            className={cn(
              "font-bold tracking-tight",
              soldPriceClass,
              soldAccent,
            )}
          >
            {formatListPrice(soldPrice, transactionType)}
          </span>
        </p>
      )}
      <span className="sr-only">{closedLabel}</span>
    </div>
  );
}
