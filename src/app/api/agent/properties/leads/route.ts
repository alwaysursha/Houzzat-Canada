import { NextResponse } from "next/server";
import { requireAgentPropertiesContext } from "@/lib/agent/properties/access";
import { listAgentPropertyLeads } from "@/lib/agent/properties/leads";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const access = await requireAgentPropertiesContext(request);
    if (!access.ok) return access.response;
    const q = new URL(request.url).searchParams.get("q") ?? "";
    const leads = await listAgentPropertyLeads(access.ctx, q);
    return NextResponse.json({ ok: true, data: { leads } });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
