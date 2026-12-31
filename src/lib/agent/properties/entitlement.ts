import { prisma } from "@/lib/prisma";
import {
  evaluateWebListingDetailInventoryAccess,
  resolveListingEntitlementContextForRequest,
  type RequestListingEntitlementContext,
  type WorkspaceListingEntitlement,
} from "@/lib/tenancy/listing-entitlement";
import { highOctaneMustHideSyntheticListing } from "@/lib/tenancy/templates/high-octane-public-showcase";
import { stagingSnapshotVisibleFromResolution } from "@/lib/tenancy/templates/high-octane-staging-snapshot-request";

export type AgentPropertyEntitlementContext = {
  entitlement: WorkspaceListingEntitlement;
  stagingSnapshotVisible: boolean;
  workspaceSlug: string | null;
};

export async function resolveAgentPropertyEntitlement(
  request: Request,
): Promise<AgentPropertyEntitlementContext> {
  const context: RequestListingEntitlementContext =
    await resolveListingEntitlementContextForRequest(request);
  return {
    entitlement: context.entitlement,
    stagingSnapshotVisible: stagingSnapshotVisibleFromResolution(
      context.resolution,
    ),
    workspaceSlug: context.resolution.ok
      ? context.resolution.host.workspaceSlug
      : null,
  };
}

export async function filterListingCardsForAgentEntitlement<
  T extends {
    mlsNumber: string;
    dataSource?: string | null;
    isMock?: boolean | null;
  },
>(cards: T[], access: AgentPropertyEntitlementContext): Promise<T[]> {
  if (cards.length === 0) return cards;
  const rows = await prisma.listing.findMany({
    where: { mlsNumber: { in: cards.map((card) => card.mlsNumber) } },
    select: {
      mlsNumber: true,
      organizationId: true,
      providerKey: true,
      dataSource: true,
      status: true,
      isMock: true,
    },
  });
  const byMls = new Map(rows.map((row) => [row.mlsNumber, row]));
  return cards.filter((card) => {
    if (
      highOctaneMustHideSyntheticListing({
        workspaceSlug: access.workspaceSlug,
        mlsNumber: card.mlsNumber,
        dataSource: card.dataSource,
        isMock: card.isMock,
      })
    ) {
      return false;
    }
    const row = byMls.get(card.mlsNumber);
    if (!row) return false;
    return evaluateWebListingDetailInventoryAccess({
      entitlement: access.entitlement,
      entitlementFilteringEnabled: true,
      stagingSnapshotVisible: access.stagingSnapshotVisible,
      organizationId: row.organizationId,
      providerKey: row.providerKey,
      dataSource: row.dataSource,
      status: row.status,
    }).allowed;
  });
}
