/**
 * Staging mode uses the approved staging deployment.
 * A production build uses the production API.
 * A development build that is not in staging mode stays on an isolated test server.
 */

import { cmaDevApiBase } from "./cma-studio-dev-api";
import {
  PRODUCTION_MOBILE_API_BASE,
  resolveMobileApiBase,
} from "./mobile-api-base";
import { configuredStagingWebOrigin, isDevFlavor, isStagingMode } from "./variant-flags";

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

  if (!isDevFlavor()) {
    return { ok: true, base: PRODUCTION_MOBILE_API_BASE };
  }

  return cmaDevApiBase(origin);
}

export function defaultCmaStudioOrigin(platform: string): string {
  if (isStagingMode()) return configuredStagingWebOrigin();
  if (platform === "android") return "http://10.0.2.2:3456";
  if (platform === "ios") return "http://localhost:3456";
  return "";
}
