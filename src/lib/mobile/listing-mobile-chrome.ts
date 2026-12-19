/**
 * Shared mobile listing chrome helpers.
 * Panel overlays sit at z-200, so listing controls must portal into the
 * overlay host instead of document.body.
 */

export function isListingDetailPathname(
  pathname: string | null | undefined,
): boolean {
  return Boolean(pathname?.startsWith("/listing/"));
}

export function listingMobileChromePortalRoot(): HTMLElement {
  const host = document.querySelector<HTMLElement>("[data-listing-sheet-host]");
  if (!host) return document.body;
  // Stay inside the overlay stacking context so listing gates and booking
  // sheets can still cover the action panel.
  return host.querySelector<HTMLElement>(".listing-sheet-motion") ?? host;
}
