/**
 * GET audio bytes for one voice note.
 * Reuses loadAgentLeadVoiceAttachmentAudio. The object key is never returned.
 */

import { ChatMediaStorageNotConfiguredError } from "@/lib/chat/voice-notes/storage";
import { loadAgentLeadVoiceAttachmentAudio } from "@/lib/conversations/agent-conversation-voice";
import { isDatabaseUnavailableError } from "@/lib/errors";
import { authorizeMobileChatContext } from "@/lib/mobile/v2/chat-context";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type Params = {
  params: Promise<{ leadId: string; messageId: string; attachmentId: string }>;
};

export async function GET(request: Request, { params }: Params) {
  try {
    const access = await authorizeMobileChatContext(request);
    if (!access.ok) {
      return Response.json(
        { ok: false, code: access.code, message: access.message },
        { status: access.status },
      );
    }
    const { leadId, messageId, attachmentId } = await params;
    return await loadAgentLeadVoiceAttachmentAudio(
      prisma,
      access.ctx,
      leadId,
      messageId,
      attachmentId,
    );
  } catch (error) {
    if (error instanceof ChatMediaStorageNotConfiguredError) {
      return Response.json(
        { ok: false, code: "SERVER_ERROR", message: error.message },
        { status: error.status },
      );
    }
    if (isDatabaseUnavailableError(error)) {
      return Response.json(
        { ok: false, code: "SERVER_ERROR", message: "Failed to load" },
        { status: 503 },
      );
    }
    return Response.json(
      { ok: false, code: "SERVER_ERROR", message: "Failed to load" },
      { status: 500 },
    );
  }
}
