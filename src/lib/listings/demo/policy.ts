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

/**
 * Demo inventory is visible only for the workspace that enabled it,
 * and only inside that workspace's authorized owner preview.
 */
export function demoInventoryAllowed(input: {
  mode: ListingInventoryMode;
  workspaceId: string;
  previewWorkspaceId: string | null;
}): boolean {
  return input.mode === "DEMO" && input.previewWorkspaceId === input.workspaceId && input.workspaceId.length > 0;
}

/**
 * Synthetic catalog rows only. Real MLS numbers and FSBO identifiers stay outside this check.
 * The server already withholds these rows from public visitors.
 */
export function isSyntheticDemoListing(input: {
  mlsNumber?: string | null;
  dataSource?: string | null;
}): boolean {
  if (input.dataSource === "demo") return true;
  return (input.mlsNumber ?? "").trim().toUpperCase().startsWith("DEMO-");
}

/**
 * Missing settings, NONE, and LIVE_MLS all keep the existing entitlement path.
 * DEMO replaces that response only for the matching owner preview.
 */
export function usesExistingMlsEntitlement(input: {
  mode: ListingInventoryMode;
  workspaceId: string;
  previewWorkspaceId: string | null;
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
