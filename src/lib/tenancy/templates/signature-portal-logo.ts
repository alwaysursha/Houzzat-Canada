/**
 * A workspace logo is a wordmark when it is clearly wider than it is tall.
 * Square monograms stay on the existing name treatment. Measured from the
 * uploaded pixels so no extra branding columns are required.
 */
export const SIGNATURE_PORTAL_WORDMARK_MIN_RATIO = 1.45;

/**
 * Light wordmark for one workspace's navy surfaces.
 * Original file is 1024×436 with transparent padding. It is not the business logo.
 */
export const SIGNATURE_PORTAL_WORDMARK_ON_DARK_SRC =
  "/templates/signature-portal/wordmark-on-dark.png";

const SIGNATURE_PORTAL_WORDMARK_ON_DARK_WORKSPACE_SLUG = "bruce-bell";

/** Returns the light wordmark only for the workspace that owns that file. */
export function signaturePortalWordmarkOnDarkSrc(
  workspaceSlug: string | null | undefined,
): string | null {
  if (workspaceSlug !== SIGNATURE_PORTAL_WORDMARK_ON_DARK_WORKSPACE_SLUG) return null;
  return SIGNATURE_PORTAL_WORDMARK_ON_DARK_SRC;
}

export function isSignaturePortalWordmark(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    return false;
  }
  return width / height >= SIGNATURE_PORTAL_WORDMARK_MIN_RATIO;
}

/** Same-origin display asset. The stored logo file is left unchanged. */
export function signaturePortalLogoDisplaySrc(
  logoUrl: string | null,
  brandingVersion: number,
): string | null {
  if (!logoUrl?.trim()) return null;
  const version = Number.isFinite(brandingVersion) && brandingVersion >= 0
    ? Math.floor(brandingVersion)
    : 0;
  return `/api/tenancy/logo-display?v=${version}`;
}
