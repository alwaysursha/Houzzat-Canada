import { NextResponse } from "next/server";
import {
  deleteAgentChatQuickReply,
  isValidQuickReplyId,
  parseQuickReplyPatchBody,
  readRequestJsonLimited,
  resolveQuickReplyOwner,
  updateAgentChatQuickReply,
  type AgentChatQuickReplyDb,
} from "@/lib/conversations/agent-chat-quick-replies";
import { isDatabaseUnavailableError } from "@/lib/errors";
import { authorizeMobileChatContext } from "@/lib/mobile/v2/chat-context";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

function db(): AgentChatQuickReplyDb {
  return prisma as unknown as AgentChatQuickReplyDb;
}

async function ownerOrResponse(request: Request) {
  const access = await authorizeMobileChatContext(request);
  if (!access.ok) {
    return {
      error: NextResponse.json(
        { ok: false, code: access.code, message: access.message },
        { status: access.status },
      ),
    };
  }
  const owner = resolveQuickReplyOwner(access.ctx);
  if (!owner.ok) {
    return {
      error: NextResponse.json(
        { ok: false, code: "WORKSPACE_FORBIDDEN", message: "Workspace required" },
        { status: owner.status },
      ),
    };
  }
  return { owner };
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const gate = await ownerOrResponse(request);
    if ("error" in gate && gate.error) return gate.error;
    const { id } = await params;
    if (!isValidQuickReplyId(id)) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", message: "Not found" },
        { status: 404 },
      );
    }
    const raw = await readRequestJsonLimited(request);
    if (!raw.ok) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid payload" },
        { status: raw.status },
      );
    }
    const parsed = parseQuickReplyPatchBody(raw.value);
    if (!parsed.ok) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid payload" },
        { status: 400 },
      );
    }
    const updated = await updateAgentChatQuickReply(db(), gate.owner, id, parsed);
    if (!updated.ok) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", message: "Not found" },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, data: { reply: updated.reply } });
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

export async function DELETE(request: Request, { params }: Params) {
  try {
    const gate = await ownerOrResponse(request);
    if ("error" in gate && gate.error) return gate.error;
    const { id } = await params;
    if (!isValidQuickReplyId(id)) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", message: "Not found" },
        { status: 404 },
      );
    }
    const removed = await deleteAgentChatQuickReply(db(), gate.owner, id);
    if (!removed.ok) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", message: "Not found" },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, data: { deleted: true } });
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      return NextResponse.json(
        { ok: false, code: "SERVER_ERROR", message: "Failed to delete" },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message: "Failed to delete" },
      { status: 500 },
    );
  }
}
