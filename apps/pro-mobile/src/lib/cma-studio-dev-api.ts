/**
 * Development-build CMA server selection.
 * The production Android bundle replaces this module with a stub that does
 * not contain the retired production refusal.
 */

import {
  isApprovedStagingWebOrigin,
  isBlockedStagingPage,
} from "./mobile-api-base";

const PRODUCTION_HOSTS = new Set([
  "app.houzzatpro.com",
  "houzzatpro.com",
  "www.houzzatpro.com",
  "houzzat.com",
  "www.houzzat.com",
]);

export function cmaDevApiBase(
  origin: string,
): { ok: true; base: string } | { ok: false; reason: string } {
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
