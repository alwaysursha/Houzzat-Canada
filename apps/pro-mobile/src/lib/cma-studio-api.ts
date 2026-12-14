/**
 * CMA Studio talks only to an isolated server.
 * Staging mode uses the approved staging deployment.
 * Every other build rejects the production API, which does not contain this feature branch.
 */

import { isApprovedStagingWebOrigin, isBlockedStagingPage, resolveMobileApiBase } from "./mobile-api-base";
import { configuredStagingWebOrigin, isStagingMode } from "./variant-flags";

const PRODUCTION_HOSTS = new Set([
  "app.houzzatpro.com",
  "houzzatpro.com",
  "www.houzzatpro.com",
  "houzzat.com",
  "www.houzzat.com",
]);

export function cmaStudioApiBase(
  origin: string,
): { ok: true; base: string } | { ok: false; reason: string } {
  if (isStagingMode()) {
    const decision = resolveMobileApiBase({
      devFlavor: true,
      configuredOrigin: configuredStagingWebOrigin(),
    });
    if (!decision.ok) return { ok: false, reason: decision.reason };
    const requested = origin.trim();
    if (requested) {
      try {
        if (new URL(requested).origin !== decision.webOrigin) {
          return {
            ok: false,
            reason: "Staging mode only uses the HouzzatPRO staging deployment.",
          };
        }
      } catch {
        return { ok: false, reason: "The staging server address is not valid." };
      }
    }
    return { ok: true, base: decision.base };
  }

  const raw = origin.trim();
  if (!raw) {
    return {
      ok: false,
      reason:
        "Enter the isolated CMA Studio test server. This build does not call the production API.",
    };
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "The test server address is not valid." };
  }
  const host = url.hostname.toLowerCase();
  if (isBlockedStagingPage(raw)) {
    return {
      ok: false,
      reason: "That server is not the permanent HouzzatPRO staging host.",
    };
  }
  if (
    PRODUCTION_HOSTS.has(host) ||
    host.endsWith(".houzzatpro.com") ||
    host.endsWith(".houzzat.com")
  ) {
    return {
      ok: false,
      reason:
        "CMA Studio is not on the production API. Use an isolated test server that contains this feature branch.",
    };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, reason: "The test server address is not valid." };
  }
  if (isApprovedStagingWebOrigin(url.origin)) {
    return {
      ok: false,
      reason: "This build is not in staging mode, so it will not call the staging server.",
    };
  }
  return { ok: true, base: `${url.origin}/api/mobile/v2` };
}

export function defaultCmaStudioOrigin(platform: string): string {
  if (isStagingMode()) return configuredStagingWebOrigin();
  if (platform === "android") return "http://10.0.2.2:3456";
  if (platform === "ios") return "http://localhost:3456";
  return "";
}
