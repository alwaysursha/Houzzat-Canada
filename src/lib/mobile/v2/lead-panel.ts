/**
 * Authorized read of one lead-profile panel.
 * The loader still applies canAccessLead before customer-owned rows.
 */

import type { AgentOrgContext } from "@/lib/agent";
import { isDatabaseUnavailableError } from "@/lib/errors";
import { authorizeMobileChatContext } from "@/lib/mobile/v2/chat-context";
import { NextResponse } from "next/server";

type Params = { params: Promise<{ leadId: string }> };

export async function mobileLeadPanel<T>(
  request: Request,
  params: Params["params"],
  load: (ctx: AgentOrgContext, leadId: string) => Promise<T | null>,
): Promise<NextResponse> {
  try {
    const access = await authorizeMobileChatContext(request);
    if (!access.ok) {
      return NextResponse.json(
        { ok: false, code: access.code, message: access.message },
        { status: access.status },
      );
    }
    const { leadId } = await params;
    const panel = await load(access.ctx, leadId);
    if (!panel) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", message: "Not found" },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, data: panel });
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      return NextResponse.json(
        { ok: false, code: "SERVER_ERROR", message: "Failed to load" },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message: "Failed to load" },
      { status: 500 },
    );
  }
}
