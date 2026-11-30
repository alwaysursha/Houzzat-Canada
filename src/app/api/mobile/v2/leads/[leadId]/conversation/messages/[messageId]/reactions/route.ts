/**
 * POST /api/mobile/v2/leads/[leadId]/conversation/messages/[messageId]/reactions
 * Toggles one catalog reaction. Reuses handleToggleConversationReaction.
 */

import { NextResponse } from "next/server";
import { normalizeChatReactionKey } from "@/lib/chat/emoji-catalog";
import { handleToggleConversationReaction } from "@/lib/conversations/chat-rich-features";
import { isDatabaseUnavailableError } from "@/lib/errors";
import { parseJsonText } from "@/lib/http/json-body";
import { authorizeMobileChatContext } from "@/lib/mobile/v2/chat-context";
import { loadMobileChatLead } from "@/lib/mobile/v2/chat-lead";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type Params = { params: Promise<{ leadId: string; messageId: string }> };

export async function POST(request: Request, { params }: Params) {
  try {
    const access = await authorizeMobileChatContext(request);
    if (!access.ok) {
      return NextResponse.json(
        { ok: false, code: access.code, message: access.message },
        { status: access.status },
      );
    }
    const parsedJson = parseJsonText(await request.text());
    if (parsedJson.parse !== "ok") {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid payload" },
        { status: 400 },
      );
    }
    const keyRaw =
      parsedJson.data &&
      typeof parsedJson.data === "object" &&
      !Array.isArray(parsedJson.data) &&
      typeof (parsedJson.data as { key?: unknown }).key === "string"
        ? (parsedJson.data as { key: string }).key
        : "";
    if (!normalizeChatReactionKey(keyRaw)) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid reaction" },
        { status: 400 },
      );
    }

    const { leadId, messageId } = await params;
    const loaded = await loadMobileChatLead(access.ctx, leadId);
    if (!loaded.ok || !loaded.conversation) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", message: "Not found" },
        { status: 404 },
      );
    }

    const result = await handleToggleConversationReaction(prisma, {
      workspaceId: loaded.lead.workspaceId,
      conversationId: loaded.conversation.id,
      messageId,
      userId: access.userId,
      key: keyRaw,
    });
    if (!result.ok) {
      const status = result.status === 429 ? 429 : result.status;
      return NextResponse.json(
        {
          ok: false,
          code: status === 429 ? "RATE_LIMITED" : "VALIDATION_ERROR",
          message:
            result.body &&
            typeof result.body === "object" &&
            "error" in result.body &&
            typeof (result.body as { error?: unknown }).error === "string"
              ? (result.body as { error: string }).error
              : "Could not update reaction",
        },
        { status },
      );
    }
    return NextResponse.json({ ok: true, data: result.body });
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
