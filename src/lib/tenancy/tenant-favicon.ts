/**
 * Stage 3K.5.5.3 — request-scoped tenant favicon resolution + SVG generation.
 */
import type { Metadata } from "next";
import { validateBrandColor } from "@/lib/tenancy/brand-colors";
import type { MarketingPresentationBrand } from "@/lib/tenancy/marketing-presentation-brand";
import { absoluteUrlForOrigin } from "@/lib/tenancy/resolve-trusted-request-origin";

const GENERATED_FAVICON_PATH = "/api/tenancy/favicon";
const SAFE_INITIAL_RE = /^[A-Z0-9]$/;
const FALLBACK_PRIMARY = "#6B7280";

/** Versioned API path — cache bust when WorkspaceBranding.version changes. */
export function tenantFaviconApiHref(version: number): string {
  const v = Number.isFinite(version) && version >= 0 ? Math.floor(version) : 0;
  return `${GENERATED_FAVICON_PATH}?v=${v}`;
}

export function resolveTenantFaviconHref(
  brand: Pick<MarketingPresentationBrand, "faviconUrl" | "version">,
): string {
  const custom = brand.faviconUrl?.trim();
  if (custom) return custom;
  return tenantFaviconApiHref(brand.version);
}

export type TenantFaviconMetadataOptions = {
  /**
   * Emit 16, 32, 48, 180, 192, and 512 icon links for an uploaded favicon.
   * Generated letter marks and explicit single-file brands stay unchanged.
   */
  deriveSizes?: boolean;
};

const DERIVED_FAVICON_SIZES = [16, 32, 48, 192, 512] as const;

/** Versioned raster of the workspace's uploaded favicon. */
export function sizedTenantFaviconHref(version: number, size: number): string {
  const v = Number.isFinite(version) && version >= 0 ? Math.floor(version) : 0;
  return `${GENERATED_FAVICON_PATH}?size=${size}&v=${v}`;
}

function absoluteIcon(canonicalOrigin: string, href: string): string {
  return href.startsWith("http")
    ? href
    : absoluteUrlForOrigin(canonicalOrigin, href) ?? href;
}

export function resolveTenantFaviconMetadata(
  brand: MarketingPresentationBrand,
  canonicalOrigin: string,
  options?: TenantFaviconMetadataOptions,
): NonNullable<Metadata["icons"]> {
  const href = resolveTenantFaviconHref(brand);
  const iconUrl = absoluteIcon(canonicalOrigin, href);
  const isGenerated = href.startsWith(GENERATED_FAVICON_PATH);
  const custom = Boolean(brand.faviconUrl?.trim());

  if (options?.deriveSizes && custom && !isGenerated) {
    const sized = (size: number) =>
      absoluteIcon(canonicalOrigin, sizedTenantFaviconHref(brand.version, size));
    return {
      icon: DERIVED_FAVICON_SIZES.map((size) => ({
        url: sized(size),
        sizes: `${size}x${size}`,
        type: "image/png" as const,
      })),
      shortcut: sized(32),
      apple: [{ url: sized(180), sizes: "180x180", type: "image/png" }],
    };
  }

  return {
    icon: [
      {
        url: iconUrl,
        type: isGenerated ? "image/svg+xml" : undefined,
      },
    ],
    shortcut: iconUrl,
    apple: iconUrl,
  };
}

/** Safe single-character mark for SVG — never injects raw displayName. */
export function safeFaviconInitial(displayName: string): string {
  const candidate = displayName.trim().charAt(0).toUpperCase();
  if (SAFE_INITIAL_RE.test(candidate)) return candidate;
  return "R";
}

export function resolveFaviconPrimaryColor(raw: string | null | undefined): string {
  const result = validateBrandColor(raw ?? "");
  return result.ok ? result.value : FALLBACK_PRIMARY;
}

/**
 * Deterministic neutral tenant mark: rounded square + initial letter.
 * No scripts, external refs, or user-controlled markup.
 */
export function buildGeneratedTenantFaviconSvg(input: {
  primaryColor: string;
  initial: string;
}): string {
  const fill = resolveFaviconPrimaryColor(input.primaryColor);
  const initial = SAFE_INITIAL_RE.test(input.initial) ? input.initial : "R";

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" role="img" aria-hidden="true">',
    `<rect width="32" height="32" rx="7" fill="${fill}"/>`,
    `<text x="16" y="22" font-family="system-ui,-apple-system,sans-serif" font-size="17" font-weight="700" fill="#FFFFFF" text-anchor="middle">${initial}</text>`,
    "</svg>",
  ].join("");
}

export function faviconResponseCacheControl(): string {
  return "public, max-age=3600, stale-while-revalidate=86400";
}
