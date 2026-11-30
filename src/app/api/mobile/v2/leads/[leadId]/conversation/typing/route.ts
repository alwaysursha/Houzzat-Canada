/**
 * POST typing heartbeat for the open conversation only.
 * Reuses setAgentLeadConversationTyping (assignee, 5s TTL, rate limit).
 */

import { NextResponse } from "next/server";
import { setAgentLeadConversationTyping } from "@/lib/conversations/agent-conversation-typing";
import { isDatabaseUnavailableError } from "@/lib/errors";
import { authorizeMobileChatContext } from "@/lib/mobile/v2/chat-context";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type Params = { params: Promise<{ leadId: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const access = await authorizeMobileChatContext(request);
    if (!access.ok) {
      return NextResponse.json(
        { ok: false, code: access.code, message: access.message },
        { status: access.status },
      );
    }
    const { leadId } = await params;
    const result = await setAgentLeadConversationTyping(
      prisma,
      access.ctx,
      leadId,
      request,
    );
    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          code: result.status === 429 ? "RATE_LIMITED" : "VALIDATION_ERROR",
          message: "Could not update typing",
        },
        { status: result.status },
      );
    }
    return NextResponse.json({ ok: true, data: result.data });
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      return NextResponse.json(
        { ok: false, code: "SERVER_ERROR", message: "Failed to update" },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message: "Failed to update" },
      { status: 500 },
    );
  }
}
