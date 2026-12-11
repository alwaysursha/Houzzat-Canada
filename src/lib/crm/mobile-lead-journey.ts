import { prisma } from "@/lib/prisma";

const journeySelect = {
  id: true,
  type: true,
  title: true,
  path: true,
  mlsNumber: true,
  createdAt: true,
} as const;

export type MobileJourneyActivity = {
  id: string;
  type: string;
  body: string | null;
  createdAt: string;
  mlsNumber?: string;
};

function bodyFor(event: {
  type: string;
  title: string | null;
  path: string | null;
  mlsNumber: string | null;
  firstView: boolean;
  firstPage: boolean;
}): string {
  if (event.type === "LISTING_VIEW") {
    const label = event.firstView ? "First property viewed" : "Property view";
    const mls = event.mlsNumber ? ` · ${event.mlsNumber}` : "";
    return `${label}${mls}`;
  }
  if (event.type === "PAGE_VIEW") {
    return event.firstPage ? "First website visit" : "Website visit";
  }
  if (event.type === "SIGN_UP") return "New lead registration";
  return event.title?.trim() || event.type.replaceAll("_", " ");
}

/** Recent journey rows plus the original property view and first page. */
export async function loadMobileJourneyActivities(
  customerId: string,
): Promise<MobileJourneyActivity[]> {
  try {
    const whereUser = { userId: customerId };
    const [recent, firstView, firstPage] = await Promise.all([
      prisma.activityEvent.findMany({
        where: {
          ...whereUser,
          type: { in: ["LISTING_VIEW", "PAGE_VIEW", "SIGN_UP"] },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: journeySelect,
      }),
      prisma.activityEvent.findFirst({
        where: { ...whereUser, type: "LISTING_VIEW" },
        orderBy: { createdAt: "asc" },
        select: journeySelect,
      }),
      prisma.activityEvent.findFirst({
        where: { ...whereUser, type: "PAGE_VIEW" },
        orderBy: { createdAt: "asc" },
        select: journeySelect,
      }),
    ]);
    const rows = new Map<string, (typeof recent)[number]>();
    for (const row of recent) rows.set(row.id, row);
    if (firstView) rows.set(firstView.id, firstView);
    if (firstPage) rows.set(firstPage.id, firstPage);
    return [...rows.values()].map((row) => ({
      id: row.id,
      type: row.type,
      body: bodyFor({
        type: row.type,
        title: row.title,
        path: row.path,
        mlsNumber: row.mlsNumber,
        firstView: firstView?.id === row.id,
        firstPage: firstPage?.id === row.id,
      }),
      createdAt: row.createdAt.toISOString(),
      ...(row.mlsNumber ? { mlsNumber: row.mlsNumber } : {}),
    }));
  } catch (error) {
    console.error(
      "[crm] journey load failed",
      error instanceof Error ? error.name : "error",
    );
    return [];
  }
}
