import { NextResponse, type NextRequest } from "next/server";
import { trustedBrandingAssetFetchUrl } from "@/lib/tenancy/branding-assets/trusted-url";
import {
  parseFaviconRasterSize,
  renderWorkspaceFaviconPng,
  type FaviconRasterSize,
} from "@/lib/tenancy/favicon-raster";
import { isHouzzatProPlatformRoot } from "@/lib/tenancy/platform-hostname";
import { resolveRequestTenancy } from "@/lib/tenancy/resolve-request-tenancy";
import { absoluteUrlForOrigin } from "@/lib/tenancy/resolve-trusted-request-origin";
import { HIGH_OCTANE_FAVICON_URL } from "@/lib/tenancy/templates/resolve-royal-collection-view";
import { HIGH_OCTANE_STAGING_WORKSPACE_SLUG } from "@/lib/tenancy/templates/high-octane-staging-slug";
import {
  buildGeneratedTenantFaviconSvg,
  faviconResponseCacheControl,
  resolveFaviconPrimaryColor,
  safeFaviconInitial,
} from "@/lib/tenancy/tenant-favicon";

const MAX_FAVICON_SOURCE_BYTES = 5 * 1024 * 1024;

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function notFound() {
  return new NextResponse("Not found", { status: 404 });
}

export async function GET(request: NextRequest) {
  const host = request.headers.get("host")?.split(":")[0] ?? "";
  if (!host || isHouzzatProPlatformRoot(host)) {
    return notFound();
  }

  const tenancy = await resolveRequestTenancy(request);
  if (!tenancy.ok) {
    return notFound();
  }

  const { brand } = tenancy;
  if (tenancy.workspaceSlug === HIGH_OCTANE_STAGING_WORKSPACE_SLUG) {
    return NextResponse.redirect(new URL(HIGH_OCTANE_FAVICON_URL, request.url), {
      status: 302,
      headers: {
        "Cache-Control": faviconResponseCacheControl(),
        Vary: "Host",
      },
    });
  }
  const customFavicon = brand.faviconUrl?.trim();
  if (customFavicon) {
    const target = customFavicon.startsWith("http")
      ? customFavicon
      : absoluteUrlForOrigin(tenancy.origin, customFavicon) ?? customFavicon;
    const size = parseFaviconRasterSize(request.nextUrl.searchParams.get("size"));
    const trusted = trustedBrandingAssetFetchUrl({
      url: customFavicon,
      workspaceId: tenancy.workspaceId,
      kind: "favicon",
      publicBaseUrl: process.env.BRANDING_ASSETS_PUBLIC_BASE_URL ?? null,
      tenantOrigin: tenancy.origin,
    });
    const rendered = trusted ? await renderStoredFavicon(trusted, size) : null;
    if (rendered) {
      return new NextResponse(pngResponseBody(rendered), {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Content-Security-Policy": "default-src 'none'",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": faviconResponseCacheControl(),
          Vary: "Host",
        },
      });
    }
    return NextResponse.redirect(target, {
      status: 302,
      headers: {
        "Cache-Control": faviconResponseCacheControl(),
        Vary: "Host",
      },
    });
  }

  // Version query is cache-busting only — branding comes from hostname resolution.
  void request.nextUrl.searchParams.get("v");

  const svg = buildGeneratedTenantFaviconSvg({
    primaryColor: resolveFaviconPrimaryColor(brand.colors.primary),
    initial: safeFaviconInitial(brand.displayName),
  });

  return new NextResponse(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": faviconResponseCacheControl(),
      Vary: "Host",
    },
  });
}

/** Fetch only this workspace's stored favicon and draw a sized PNG. */
function pngResponseBody(png: Buffer): ArrayBuffer {
  const copy = new ArrayBuffer(png.byteLength);
  new Uint8Array(copy).set(png);
  return copy;
}

async function renderStoredFavicon(
  url: string,
  size: FaviconRasterSize,
): Promise<Buffer | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;

  try {
    const response = await fetch(parsed, {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "image/png,image/jpeg,image/webp" },
    });
    if (!response.ok) return null;
    const declared = Number(response.headers.get("content-length") ?? "0");
    if (Number.isFinite(declared) && declared > MAX_FAVICON_SOURCE_BYTES) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_FAVICON_SOURCE_BYTES) return null;
    return renderWorkspaceFaviconPng(bytes, size);
  } catch {
    return null;
  }
}
