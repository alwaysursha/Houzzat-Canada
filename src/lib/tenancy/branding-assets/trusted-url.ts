import { brandingAssetFolder, type BrandingAssetKind } from "@/lib/tenancy/branding-assets/kinds";
import { extractBrandingObjectKeyFromUrl } from "@/lib/tenancy/branding-assets/keys";
import { absoluteUrlForOrigin } from "@/lib/tenancy/resolve-trusted-request-origin";

/**
 * Rebuild a fetch URL for one workspace's stored branding object.
 * The stored string is not fetched as-is: the object key must belong to
 * that workspace, and the host must be the configured public base or the
 * tenant's own /uploads path. Query strings, userinfo, and other hosts are dropped.
 */
export function trustedBrandingAssetFetchUrl(input: {
  url: string;
  workspaceId: string;
  kind: BrandingAssetKind;
  publicBaseUrl: string | null;
  tenantOrigin: string;
}): string | null {
  const key = extractBrandingObjectKeyFromUrl(input.url, input.workspaceId);
  if (!key) return null;
  const folder = `/branding/${brandingAssetFolder(input.kind)}/`;
  if (!key.includes(folder)) return null;

  const trimmed = input.url.trim();
  const localPath = `/uploads/branding/${key}`;
  if (trimmed === localPath || trimmed.startsWith(`${localPath}?`)) {
    return absoluteUrlForOrigin(input.tenantOrigin, localPath);
  }

  const base = normalizeBase(input.publicBaseUrl);
  if (!base) return null;
  let stored: URL;
  let baseUrl: URL;
  try {
    stored = new URL(trimmed);
    baseUrl = new URL(base);
  } catch {
    return null;
  }
  if (stored.username || stored.password) return null;
  if (stored.protocol !== "https:") return null;
  if (stored.origin !== baseUrl.origin) return null;

  const expectedPath = `${baseUrl.pathname.replace(/\/$/, "")}/${key}`.replace(/\/{2,}/g, "/");
  if (stored.pathname !== expectedPath) return null;
  return `${baseUrl.origin}${expectedPath}`;
}

function normalizeBase(value: string | null): string | null {
  const trimmed = value?.trim().replace(/\/$/, "") ?? "";
  return trimmed || null;
}
