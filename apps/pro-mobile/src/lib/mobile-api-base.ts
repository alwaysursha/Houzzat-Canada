/**
 * Production builds always use the live HouzzatPRO API.
 * A development build uses the approved staging deployment only when that
 * origin is selected. An empty selection keeps the separate production-testing
 * path. A wrong selection fails closed and does not fall back to production.
 */

export const PRODUCTION_WEB_ORIGIN = "https://app.houzzatpro.com";
export const PRODUCTION_MOBILE_API_BASE = `${PRODUCTION_WEB_ORIGIN}/api/mobile/v2`;

/** Permanent staging host for feat/cma-studio-v2. The protected branch alias is not approved. */
export const APPROVED_STAGING_WEB_ORIGINS = [
  "https://staging.houzzatpro.com",
] as const;

/** Hosts that belong to another staging effort. Mobile Dev must not call them. */
export const BLOCKED_STAGING_WEB_ORIGINS = [
  "http://localhost:3010",
  "http://127.0.0.1:3010",
  "https://high-octane-staging-git-feature-high-octane-roya-f9a2c5-houzzat.vercel.app",
  "https://houzzat-vercel-test-git-feat-cma-studio-v2-houzzat.vercel.app",
] as const;

export type ApiBaseDecision =
  | { ok: true; webOrigin: string; base: string }
  | { ok: false; reason: string };

/** React Native throws for the URL user-info getters, so the address text is checked instead. */
function authorityHasUserInfo(raw: string): boolean {
  const hashAt = raw.indexOf("#");
  const withoutHash = hashAt >= 0 ? raw.slice(0, hashAt) : raw;
  const scheme = withoutHash.indexOf("://");
  if (scheme < 0) return false;
  const afterScheme = withoutHash.slice(scheme + 3);
  const end = afterScheme.search(/[/?]/);
  const authority = end >= 0 ? afterScheme.slice(0, end) : afterScheme;
  return authority.includes("@");
}

function normalizedOrigin(value: string): string | null {
  const raw = value.trim();
  if (!raw || authorityHasUserInfo(raw) || raw.includes("?") || raw.includes("#")) return null;
  try {
    const url = new URL(raw);
    if (url.pathname !== "/" && url.pathname !== "") return null;
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

export function isApprovedStagingWebOrigin(value: string | null | undefined): boolean {
  const origin = value ? normalizedOrigin(value) : null;
  return Boolean(origin && (APPROVED_STAGING_WEB_ORIGINS as readonly string[]).includes(origin));
}

function pageOrigin(value: string): string | null {
  const raw = value.trim();
  if (!raw || authorityHasUserInfo(raw)) return null;
  try {
    const url = new URL(raw);
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

export function isApprovedStagingPage(value: string | null | undefined): boolean {
  if (!value) return false;
  const origin = pageOrigin(value);
  return Boolean(origin && (APPROVED_STAGING_WEB_ORIGINS as readonly string[]).includes(origin));
}

export function isBlockedStagingPage(value: string | null | undefined): boolean {
  if (!value) return false;
  const origin = pageOrigin(value);
  return Boolean(origin && (BLOCKED_STAGING_WEB_ORIGINS as readonly string[]).includes(origin));
}

function productionDecision(): ApiBaseDecision {
  return {
    ok: true,
    webOrigin: PRODUCTION_WEB_ORIGIN,
    base: PRODUCTION_MOBILE_API_BASE,
  };
}

export function resolveMobileApiBase(input: {
  devFlavor: boolean;
  configuredOrigin?: string | null;
}): ApiBaseDecision {
  const configured = input.configuredOrigin?.trim() ?? "";
  if (!input.devFlavor) {
    if (configured) {
      return {
        ok: false,
        reason: "Production builds cannot select a staging server.",
      };
    }
    return productionDecision();
  }
  if (!configured) return productionDecision();
  const origin = normalizedOrigin(configured);
  if (
    !origin ||
    !(APPROVED_STAGING_WEB_ORIGINS as readonly string[]).includes(origin)
  ) {
    return {
      ok: false,
      reason:
        "This development build is locked to the HouzzatPRO staging deployment. It will not use production or another server.",
    };
  }
  return {
    ok: true,
    webOrigin: origin,
    base: `${origin}/api/mobile/v2`,
  };
}

/** Staging sessions stay on the staging host. Other sessions never call it. */
export function mobileRequestAllowed(apiBase: string, stagingMode: boolean): boolean {
  const origin = pageOrigin(apiBase);
  if (!origin) return false;
  const staging = (APPROVED_STAGING_WEB_ORIGINS as readonly string[]).includes(origin);
  return stagingMode ? staging : !staging;
}
