/**
 * Agent-owned quick replies. Owner is the token user in the token workspace.
 */

import { NextResponse } from "next/server";
import {
  createAgentChatQuickReply,
  listAgentChatQuickReplies,
  parseQuickReplyCreateBody,
  readRequestJsonLimited,
  resolveQuickReplyOwner,
  type AgentChatQuickReplyDb,
} from "@/lib/conversations/agent-chat-quick-replies";
import { isDatabaseUnavailableError } from "@/lib/errors";
import { authorizeMobileChatContext } from "@/lib/mobile/v2/chat-context";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function db(): AgentChatQuickReplyDb {
  return prisma as unknown as AgentChatQuickReplyDb;
}

export async function GET(request: Request) {
  try {
    const access = await authorizeMobileChatContext(request);
    if (!access.ok) {
      return NextResponse.json(
        { ok: false, code: access.code, message: access.message },
        { status: access.status },
      );
    }
    const owner = resolveQuickReplyOwner(access.ctx);
    if (!owner.ok) {
      return NextResponse.json(
        { ok: false, code: "WORKSPACE_FORBIDDEN", message: "Workspace required" },
        { status: owner.status },
      );
    }
    const replies = await listAgentChatQuickReplies(db(), owner);
    return NextResponse.json({ ok: true, data: { replies } });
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

export async function POST(request: Request) {
  try {
    const access = await authorizeMobileChatContext(request);
    if (!access.ok) {
      return NextResponse.json(
        { ok: false, code: access.code, message: access.message },
        { status: access.status },
      );
    }
    const owner = resolveQuickReplyOwner(access.ctx);
    if (!owner.ok) {
      return NextResponse.json(
        { ok: false, code: "WORKSPACE_FORBIDDEN", message: "Workspace required" },
        { status: owner.status },
      );
    }
    const raw = await readRequestJsonLimited(request);
    if (!raw.ok) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid payload" },
        { status: raw.status },
      );
    }
    const parsed = parseQuickReplyCreateBody(raw.value);
    if (!parsed.ok) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid payload" },
        { status: 400 },
      );
    }
    const created = await createAgentChatQuickReply(db(), owner, parsed);
    if (!created.ok) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Quick reply limit reached" },
        { status: 409 },
      );
    }
    return NextResponse.json({ ok: true, data: { reply: created.reply } });
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      return NextResponse.json(
        { ok: false, code: "SERVER_ERROR", message: "Failed to save" },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message: "Failed to save" },
      { status: 500 },
    );
  }
}
