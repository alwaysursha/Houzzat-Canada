import { NextResponse, type NextRequest } from "next/server";
import { trustedBrandingAssetFetchUrl } from "@/lib/tenancy/branding-assets/trusted-url";
import { renderLogoDisplayPng } from "@/lib/tenancy/logo-display";
import { isHouzzatProPlatformRoot } from "@/lib/tenancy/platform-hostname";
import { resolveRequestTenancy } from "@/lib/tenancy/resolve-request-tenancy";
import { faviconResponseCacheControl } from "@/lib/tenancy/tenant-favicon";

const MAX_LOGO_SOURCE_BYTES = 5 * 1024 * 1024;

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function notFound() {
  return new NextResponse("Not found", { status: 404 });
}

export async function GET(request: NextRequest) {
  const host = request.headers.get("host")?.split(":")[0] ?? "";
  if (!host || isHouzzatProPlatformRoot(host)) return notFound();

  const tenancy = await resolveRequestTenancy(request);
  if (!tenancy.ok) return notFound();

  // Version is cache-busting only. The logo comes from this host's workspace.
  void request.nextUrl.searchParams.get("v");

  const logoUrl = tenancy.brand.logoUrl?.trim();
  if (!logoUrl) return notFound();
  const trusted = trustedBrandingAssetFetchUrl({
    url: logoUrl,
    workspaceId: tenancy.workspaceId,
    kind: "logo",
    publicBaseUrl: process.env.BRANDING_ASSETS_PUBLIC_BASE_URL ?? null,
    tenantOrigin: tenancy.origin,
  });
  if (!trusted) return notFound();

  const source = await readTrustedAsset(trusted);
  if (!source) return redirectToTrusted(trusted);

  const display = await renderLogoDisplayPng(source);
  if (display.kind === "original") return redirectToTrusted(trusted);

  return new NextResponse(pngBody(display.png), {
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

function redirectToTrusted(target: string) {
  return NextResponse.redirect(target, {
    status: 302,
    headers: {
      "Cache-Control": faviconResponseCacheControl(),
      Vary: "Host",
    },
  });
}

function pngBody(png: Buffer): ArrayBuffer {
  const copy = new ArrayBuffer(png.byteLength);
  new Uint8Array(copy).set(png);
  return copy;
}

async function readTrustedAsset(url: string): Promise<Buffer | null> {
  try {
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "image/png,image/jpeg,image/webp" },
    });
    if (!response.ok) return null;
    const declared = Number(response.headers.get("content-length") ?? "0");
    if (Number.isFinite(declared) && declared > MAX_LOGO_SOURCE_BYTES) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_LOGO_SOURCE_BYTES) return null;
    return bytes;
  } catch {
    return null;
  }
}
