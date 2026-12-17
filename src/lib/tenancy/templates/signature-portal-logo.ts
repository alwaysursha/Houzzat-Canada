/**
 * A workspace logo is a wordmark when it is clearly wider than it is tall.
 * Square monograms stay on the existing name treatment. Measured from the
 * uploaded pixels so no extra branding columns are required.
 */
export const SIGNATURE_PORTAL_WORDMARK_MIN_RATIO = 1.45;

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
