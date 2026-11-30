/**
 * GET /api/mobile/v2/leads/[leadId]/conversation/search?q=
 * Reuses the website conversation search. One page per request.
 */

import { NextResponse } from "next/server";
import { handleConversationSearchRequest } from "@/lib/conversations/chat-rich-features";
import { isDatabaseUnavailableError } from "@/lib/errors";
import { authorizeMobileChatContext } from "@/lib/mobile/v2/chat-context";
import { loadMobileChatLead } from "@/lib/mobile/v2/chat-lead";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type Params = { params: Promise<{ leadId: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const access = await authorizeMobileChatContext(request);
    if (!access.ok) {
      return NextResponse.json(
        { ok: false, code: access.code, message: access.message },
        { status: access.status },
      );
    }
    const { leadId } = await params;
    const loaded = await loadMobileChatLead(access.ctx, leadId);
    if (!loaded.ok) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", message: "Not found" },
        { status: 404 },
      );
    }
    if (!loaded.conversation) {
      return NextResponse.json({
        ok: true,
        data: {
          query: "",
          hits: [],
          page: { limit: 20, hasMore: false, nextCursor: null },
        },
      });
    }
    const result = await handleConversationSearchRequest(prisma, {
      workspaceId: loaded.lead.workspaceId,
      conversationId: loaded.conversation.id,
      url: new URL(request.url),
    });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid query" },
        { status: result.status },
      );
    }
    return NextResponse.json({ ok: true, data: result.body });
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      return NextResponse.json(
        { ok: false, code: "SERVER_ERROR", message: "Failed to search" },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message: "Failed to search" },
      { status: 500 },
    );
  }
}
