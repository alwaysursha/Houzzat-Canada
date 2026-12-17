"use client";

import { useState } from "react";
import { isSignaturePortalWordmark } from "@/lib/tenancy/templates/signature-portal-logo";
import { cn } from "@/lib/utils";

type SignaturePortalBrandVariant = "header" | "footer" | "auth";

/**
 * Workspace logo for Signature Portal only.
 * Wide business wordmarks keep their aspect ratio and stand alone.
 * Square monograms keep the small mark plus the workspace name.
 */
export function SignaturePortalBrandLockup({
  name,
  logoUrl,
  displaySrc,
  variant,
}: {
  name: string;
  logoUrl: string | null;
  displaySrc?: string | null;
  variant: SignaturePortalBrandVariant;
}) {
  const [wordmark, setWordmark] = useState(false);
  const label = name.trim();
  const showName = !logoUrl || !wordmark;

  return (
    <span
      className={cn(
        "flex min-w-0 items-center",
        showName && logoUrl ? "gap-2.5" : null,
      )}
    >
      {logoUrl ? (
        <span className={footerPlateClass(variant)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- workspace branding URL */}
          <img
            src={displaySrc || logoUrl}
            alt={wordmark ? label : ""}
            onLoad={(event) => {
              const img = event.currentTarget;
              setWordmark(isSignaturePortalWordmark(img.naturalWidth, img.naturalHeight));
            }}
            className={cn(
              "shrink-0 object-contain",
              wordmark
                ? "h-auto w-auto max-w-[160px] sm:max-w-[240px]"
                : "h-9 w-9",
            )}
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
      return "inline-flex rounded-md bg-[#F7F5F2] px-3 py-2";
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
