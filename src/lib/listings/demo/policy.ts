export function isMissingInventorySchemaSignal(code: string | null, message: string): boolean {
  if (code === "P2021" || code === "P2022") return true;
  return /WorkspaceListingInventorySetting|WorkspaceListingInventoryMode/i.test(message)
    && /does not exist|not exist/i.test(message);
}

export const LISTING_INVENTORY_MODES = ["NONE", "DEMO", "LIVE_MLS"] as const;
export type ListingInventoryMode = (typeof LISTING_INVENTORY_MODES)[number];

export function parseListingInventoryMode(value: unknown): ListingInventoryMode | null {
  if (value === "NONE" || value === "DEMO" || value === "LIVE_MLS") return value;
  return null;
}

/** Shown on a workspace website while its saved inventory mode is DEMO. */
export const DEMO_WEBSITE_NOTICE = "Demo Website — Sample Listings";

/**
 * Demo inventory is visible on the workspace that saved DEMO.
 * A preview cookie, extra host, or other workspace cannot grant it.
 */
export function demoInventoryAllowed(input: {
  mode: ListingInventoryMode;
  workspaceId: string;
}): boolean {
  return input.mode === "DEMO" && input.workspaceId.length > 0;
}

/**
 * Synthetic catalog rows only. Real MLS numbers and FSBO identifiers stay outside this check.
 */
export function isSyntheticDemoListing(input: {
  mlsNumber?: string | null;
  dataSource?: string | null;
}): boolean {
  if (input.dataSource === "demo") return true;
  return (input.mlsNumber ?? "").trim().toUpperCase().startsWith("DEMO-");
}

/**
 * Missing settings, NONE, and LIVE_MLS keep the existing entitlement path.
 * A saved DEMO mode replaces that response for the same workspace.
 */
export function usesExistingMlsEntitlement(input: {
  mode: ListingInventoryMode;
  workspaceId: string;
}): boolean {
  switch (input.mode) {
    case "NONE":
    case "LIVE_MLS":
      return true;
    case "DEMO":
      return !demoInventoryAllowed(input);
    default: {
      const _exhaustive: never = input.mode;
      return _exhaustive;
    }
  }
}
