/**
 * Master Admin inventory mode. One workspace at a time.
 * DEMO does not grant live MLS entitlement and does not copy another workspace's feed.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { writePlatformAuditEvent } from "@/lib/platform/audit";
import { ListingInventoryActionError } from "@/lib/platform/listing-inventory/errors";
import {
  LISTING_INVENTORY_MODES,
  type ListingInventoryMode,
  parseListingInventoryMode,
} from "@/lib/listings/demo/policy";
import { resolveWorkspaceListingEntitlement } from "@/lib/tenancy/listing-entitlement/resolve";

export { ListingInventoryActionError };

function parseModeOrThrow(value: unknown): ListingInventoryMode {
  const mode = parseListingInventoryMode(value);
  if (!mode) {
    throw new ListingInventoryActionError(
      `Inventory mode must be one of ${LISTING_INVENTORY_MODES.join(", ")}.`,
      400,
      "INVALID_INVENTORY_MODE",
    );
  }
  return mode;
}

export async function readListingInventoryForAdmin(
  db: PrismaClient,
  workspaceId: string,
): Promise<{ workspaceId: string; mode: ListingInventoryMode }> {
  const workspace = await db.workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, listingInventorySetting: { select: { mode: true } } },
  });
  if (!workspace) {
    throw new ListingInventoryActionError("Workspace was not found.", 404, "WORKSPACE_NOT_FOUND");
  }
  return { workspaceId, mode: workspace.listingInventorySetting?.mode ?? "NONE" };
}

export async function setListingInventoryMode(input: {
  db: PrismaClient;
  operatorId: string;
  workspaceId: string;
  mode: unknown;
}): Promise<{ workspaceId: string; mode: ListingInventoryMode }> {
  const mode = parseModeOrThrow(input.mode);
  const workspace = await input.db.workspace.findUnique({
    where: { id: input.workspaceId },
    select: { id: true },
  });
  if (!workspace) {
    throw new ListingInventoryActionError("Workspace was not found.", 404, "WORKSPACE_NOT_FOUND");
  }
  if (mode === "LIVE_MLS") {
    const entitlement = await resolveWorkspaceListingEntitlement({
      trustedWorkspaceId: input.workspaceId,
      prisma: input.db,
    });
    if (entitlement.authorities.length === 0) {
      throw new ListingInventoryActionError(
        "Live MLS inventory requires verified membership, an active connection, and an authorized agreement.",
        409,
        "LIVE_MLS_NOT_AUTHORIZED",
      );
    }
  }
  await input.db.workspaceListingInventorySetting.upsert({
    where: { workspaceId: input.workspaceId },
    create: {
      workspaceId: input.workspaceId,
      mode,
      updatedByOperatorId: input.operatorId,
    },
    update: {
      mode,
      updatedByOperatorId: input.operatorId,
    },
  });
  await writePlatformAuditEvent(
    {
      actorOperatorId: input.operatorId,
      actorType: "OPERATOR",
      action: "listing_inventory.mode_set",
      entityType: "Workspace",
      entityId: input.workspaceId,
      summary: `Listing inventory mode set to ${mode}.`,
      metadata: { mode } satisfies Prisma.InputJsonValue,
    },
    input.db,
  );
  return { workspaceId: input.workspaceId, mode };
}
