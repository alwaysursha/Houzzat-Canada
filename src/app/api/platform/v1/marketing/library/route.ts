import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import { prisma } from "@/lib/prisma";
import { listPlatformMarketingLibrary } from "@/lib/marketing/library";

export const runtime = "nodejs";

export async function GET() {
  return runPlatformRouteWithOperator(async () => {
    const [library, copies, enrollments, deliveries, audit] = await Promise.all([
      listPlatformMarketingLibrary(),
      prisma.marketingCampaign.groupBy({
        by: ["libraryKey", "status"],
        where: { origin: "TENANT_COPY", libraryKey: { not: null } },
        _count: { _all: true },
      }),
      prisma.marketingEnrollment.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
      prisma.marketingDelivery.groupBy({
        by: ["channel", "status"],
        _count: { _all: true },
      }),
      prisma.marketingPlatformAuditEvent.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ]);
    return { library, copies, enrollments, deliveries, audit };
  });
}
