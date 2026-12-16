/**
 * Listing brokerage is stored on the MLS row. Older saved comparables
 * omit it. This fills the print and studio read from that row.
 */
import type { CmaSelectedComp } from "@/lib/cma/schema";
import { prisma } from "@/lib/prisma";

export async function attachListingBrokerages(
  items: CmaSelectedComp[],
): Promise<CmaSelectedComp[]> {
  const missing = items.filter(
    (item) => item.source !== "AGENT" && !item.property.brokerageName?.trim(),
  );
  if (missing.length === 0) return items;
  const rows = await prisma.listing.findMany({
    where: { mlsNumber: { in: missing.map((item) => item.mlsNumber) } },
    select: { mlsNumber: true, brokerageName: true },
  });
  const byMls = new Map(
    rows.map((row) => [row.mlsNumber, row.brokerageName.trim()]),
  );
  return items.map((item) => {
    if (item.source === "AGENT" || item.property.brokerageName?.trim()) {
      return item;
    }
    const brokerageName = byMls.get(item.mlsNumber);
    if (!brokerageName) return item;
    return {
      ...item,
      property: { ...item.property, brokerageName },
    };
  });
}
