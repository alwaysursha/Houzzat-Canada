/**
 * Production-bundle replacement for development CMA server selection.
 * This file must not contain the retired production refusal sentence.
 */

export function cmaDevApiBase(
  _origin: string,
): { ok: false; reason: string } {
  return {
    ok: false,
    reason: "This production build uses the HouzzatPRO production API.",
  };
}
