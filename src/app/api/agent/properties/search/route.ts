import { NextResponse } from "next/server";
import { requireAgentPropertiesContext } from "@/lib/agent/properties/access";
import { resolveAgentPropertyEntitlement } from "@/lib/agent/properties/entitlement";
import { searchAgentProperties } from "@/lib/agent/properties/search";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const access = await requireAgentPropertiesContext(request);
    if (!access.ok) return access.response;

    const entitlement = await resolveAgentPropertyEntitlement(request);
    const data = await searchAgentProperties({
      request,
      userId: access.ctx.user.id,
      workspaceId: access.ctx.workspaceId!,
      entitlement,
    });
    return NextResponse.json({ ok: true, data });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
