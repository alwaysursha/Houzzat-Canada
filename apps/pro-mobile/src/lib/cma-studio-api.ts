/**
 * CMA Studio talks only to an isolated test server.
 * The production mobile API does not contain this feature branch.
 */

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
  return { ok: true, base: `${url.origin}/api/mobile/v2` };
}

export function defaultCmaStudioOrigin(platform: string): string {
  if (platform === "android") return "http://10.0.2.2:3456";
  if (platform === "ios") return "http://localhost:3456";
  return "";
}
