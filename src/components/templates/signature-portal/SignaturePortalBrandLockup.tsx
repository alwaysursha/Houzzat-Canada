"use client";

import { useState } from "react";
import { isSignaturePortalWordmark } from "@/lib/tenancy/templates/signature-portal-logo";
import { cn } from "@/lib/utils";

type SignaturePortalBrandVariant = "header" | "footer" | "auth";
type LogoShape = "wide" | "monogram";

/**
 * Workspace logo for Signature Portal only.
 * The trimmed display asset is drawn at the wordmark size first, so a wide
 * logo is never placed in the monogram square. A measured square mark then
 * uses that smaller box and may sit beside the business name.
 */
export function SignaturePortalBrandLockup({
  name,
  logoUrl,
  displaySrc,
  variant,
  showName: showNameProp,
}: {
  name: string;
  logoUrl: string | null;
  displaySrc?: string | null;
  variant: SignaturePortalBrandVariant;
  /** False when the parent prints the agent name on its own line. */
  showName?: boolean;
}) {
  const [shape, setShape] = useState<LogoShape>("wide");
  const label = name.trim();
  const monogram = shape === "monogram";
  const autoShowName = !logoUrl || monogram;
  const showName =
    showNameProp === false
      ? false
      : showNameProp === true
        ? Boolean(label)
        : autoShowName;

  return (
    <span
      className={cn(
        "flex items-center",
        monogram ? "min-w-0" : "shrink-0",
        showName && logoUrl ? "gap-2.5" : null,
      )}
    >
      {logoUrl ? (
        <span className={footerPlateClass(variant)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- workspace branding URL */}
          <img
            src={displaySrc || logoUrl}
            alt={monogram ? "" : label}
            onLoad={(event) => {
              const img = event.currentTarget;
              setShape(
                isSignaturePortalWordmark(img.naturalWidth, img.naturalHeight)
                  ? "wide"
                  : "monogram",
              );
            }}
            className={
              monogram
                ? "h-9 w-9 shrink-0 object-contain"
                : "h-auto w-auto max-h-[30px] max-w-[160px] shrink-0 object-contain sm:max-h-[45px] sm:max-w-[240px]"
            }
          />
        </span>
      ) : null}
      {showName && label ? (
        <span
          className={cn(
            "truncate font-[family-name:var(--sp-font-head)] text-sm font-semibold uppercase tracking-[0.22em]",
            nameColorClass(variant),
          )}
        >
          {label}
        </span>
      ) : null}
    </span>
  );
}

function footerPlateClass(variant: SignaturePortalBrandVariant): string | undefined {
  switch (variant) {
    case "header":
    case "auth":
      return undefined;
    case "footer":
      return "inline-flex w-auto shrink-0 items-center rounded-md bg-[#F7F5F2] px-3 py-2";
    default: {
      const unreachable: never = variant;
      return unreachable;
    }
  }
}

function nameColorClass(variant: SignaturePortalBrandVariant): string {
  switch (variant) {
    case "header":
    case "auth":
      return "text-[#142B42]";
    case "footer":
      return "text-white";
    default: {
      const unreachable: never = variant;
      return unreachable;
    }
  }
}
