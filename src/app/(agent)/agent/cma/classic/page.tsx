import Link from "next/link";
import { CmaClient } from "@/components/agent/CmaClient";
import { formatPrice } from "@/lib/listings/constants";
import { prisma } from "@/lib/prisma";
import { excludeStagingSnapshotWhere } from "@/lib/tenancy/templates/high-octane-staging-snapshot";

export const metadata = { title: "Previous CMA tool" };

export default async function AgentCmaClassicPage() {
  const listings = await prisma.listing.findMany({
    where: {
      status: "ACTIVE",
      segment: { in: ["RESIDENTIAL", "COMMERCIAL"] },
      ...excludeStagingSnapshotWhere(),
    },
    orderBy: { listPrice: "asc" },
    take: 40,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl text-ink">Previous CMA tool</h1>
        <p className="mt-2 text-sm text-ink/60">
          Kept so older drafts can still be opened. New reports start in CMA Studio.
        </p>
        <Link href="/agent/cma" className="mt-3 inline-block text-sm underline">
          Back to CMA Studio
        </Link>
      </div>
      <CmaClient
        listings={listings.map((l) => ({
          mlsNumber: l.mlsNumber,
          label: `${l.addressLine}, ${l.city} · ${formatPrice(l.listPrice)}`,
          lat: l.lat,
          lng: l.lng,
          city: l.city,
          community: l.community,
          beds: l.beds,
          baths: l.baths,
          addressLine: l.addressLine,
        }))}
      />
    </div>
  );
}
