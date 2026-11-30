/**
 * POST /api/mobile/v2/leads/[leadId]/conversation/voice-notes
 * Multipart upload. Reuses sendAgentLeadVoiceNote (assignee, size, duration, private storage).
 */

import { NextResponse } from "next/server";
import { ChatMediaStorageNotConfiguredError } from "@/lib/chat/voice-notes/storage";
import { sendAgentLeadVoiceNote } from "@/lib/conversations/agent-conversation-voice";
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
    const result = await sendAgentLeadVoiceNote(
      prisma,
      access.ctx,
      leadId,
      request,
    );
    if (!result.ok) {
      const status = result.status;
      const message =
        result.body &&
        typeof result.body === "object" &&
        "error" in result.body &&
        typeof (result.body as { error?: unknown }).error === "string"
          ? (result.body as { error: string }).error
          : "Could not send voice note";
      return NextResponse.json(
        {
          ok: false,
          code:
            status === 429
              ? "RATE_LIMITED"
              : status === 403
                ? "WORKSPACE_FORBIDDEN"
                : "VALIDATION_ERROR",
          message,
        },
        { status },
      );
    }
    return NextResponse.json({ ok: true, data: result.data });
  } catch (error) {
    if (error instanceof ChatMediaStorageNotConfiguredError) {
      return NextResponse.json(
        { ok: false, code: "SERVER_ERROR", message: error.message },
        { status: error.status },
      );
    }
    if (isDatabaseUnavailableError(error)) {
      return NextResponse.json(
        { ok: false, code: "SERVER_ERROR", message: "Failed to send" },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message: "Failed to send" },
      { status: 500 },
    );
  }
}
