import { NextResponse } from "next/server";
import { requireAgentPropertiesContext } from "@/lib/agent/properties/access";
import {
  filterListingCardsForAgentEntitlement,
  resolveAgentPropertyEntitlement,
} from "@/lib/agent/properties/entitlement";
import { loadSavedListingCardsForUser } from "@/lib/mobile/v2/load-saved-listing-cards";
import {
  isListingSavedByUser,
  listSavedMlsForUser,
} from "@/lib/mobile/v2/saved-listings";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const access = await requireAgentPropertiesContext(request);
    if (!access.ok) return access.response;

    const url = new URL(request.url);
    const mlsParam = url.searchParams.get("mlsNumber")?.trim();
    if (mlsParam) {
      const saved = await isListingSavedByUser(access.ctx.user.id, mlsParam);
      return NextResponse.json({ ok: true, data: { saved } });
    }

    const enrich = url.searchParams.get("enrich");
    if (enrich === "cards") {
      const entitlement = await resolveAgentPropertyEntitlement(request);
      const limitRaw = url.searchParams.get("limit");
      const offsetRaw = url.searchParams.get("offset");
      const limit = limitRaw ? Number(limitRaw) : undefined;
      const offset = offsetRaw ? Number(offsetRaw) : undefined;
      const page = await loadSavedListingCardsForUser(access.ctx.user.id, {
        limit: Number.isFinite(limit) ? limit : undefined,
        offset: Number.isFinite(offset) ? offset : undefined,
      });
      const cards = page.listings.flatMap((row) =>
        row.card ? [row.card] : [],
      );
      const entitled = await filterListingCardsForAgentEntitlement(
        cards,
        entitlement,
      );
      const entitledMls = new Set(entitled.map((card) => card.mlsNumber));
      return NextResponse.json({
        ok: true,
        data: {
          listings: entitled,
          missingMls: page.listings
            .filter((row) => row.card == null || !entitledMls.has(row.mlsNumber))
            .map((row) => row.mlsNumber),
          total: page.total,
          hasMore: page.hasMore,
          limit: page.limit,
          offset: page.offset,
        },
      });
    }

    const mlsNumbers = await listSavedMlsForUser(access.ctx.user.id);
    return NextResponse.json({ ok: true, data: { mlsNumbers } });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
