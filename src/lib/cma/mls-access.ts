/**
 * Workspace MLS entitlement for CMA inventory reads.
 * Tokens stay in platform storage. This helper only checks tenant grants.
 */
import {
  entitlementHasCapability,
  resolveWorkspaceListingEntitlement,
} from "@/lib/tenancy/listing-entitlement";

export type CmaMlsAccess = {
  canReadActive: boolean;
  canReadSold: boolean;
  canReadHistory: boolean;
};

export async function resolveCmaMlsAccess(workspaceId: string | null | undefined): Promise<CmaMlsAccess> {
  const trustedWorkspaceId = workspaceId?.trim() ?? "";
  if (!trustedWorkspaceId) {
    return { canReadActive: false, canReadSold: false, canReadHistory: false };
  }
  const entitlement = await resolveWorkspaceListingEntitlement({
    trustedWorkspaceId,
  });
  return {
    canReadActive: entitlementHasCapability(entitlement, "ACTIVE_LISTINGS"),
    canReadSold: entitlementHasCapability(entitlement, "SOLD"),
    canReadHistory: entitlementHasCapability(entitlement, "HISTORY"),
  };
}

export function cmaStatusAllowed(status: string, access: CmaMlsAccess): boolean {
  if (status === "SOLD" || status === "LEASED") return access.canReadSold;
  if (status === "ACTIVE" || status === "SOLD_CONDITIONAL") return access.canReadActive;
  return access.canReadHistory;
}
