/**
 * Stage 5.6 — POST share-activity logging for Viewings Planner.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeMobileChatContext } from "@/lib/mobile/v2/chat-context";
import { authorizeMobileLeadAccess } from "@/lib/mobile/v2/lead-access";
import {
  deliverViewingPlanShare,
  logViewingShareActivity,
} from "@/lib/mobile/v2/viewings-planner";

export const runtime = "nodejs";

const schema = z.object({
  channel: z.enum([
    "email",
    "whatsapp",
    "sms",
    "copy_link",
    "native_share",
    "crm_email",
    "crm_chat",
  ]),
  targetLeadId: z.string().trim().min(1).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ leadId: string }> },
) {
  try {
    const { leadId } = await context.params;
    const access = await authorizeMobileLeadAccess(request, leadId);
    if (!access.ok) {
      return NextResponse.json(
        { ok: false, code: access.code, message: access.message },
        { status: access.status },
      );
    }

    let json: unknown;
    try {
      json = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid JSON" },
        { status: 400 },
      );
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid channel" },
        { status: 400 },
      );
    }

    if (
      parsed.data.channel === "crm_email" ||
      parsed.data.channel === "crm_chat"
    ) {
      const chat = await authorizeMobileChatContext(request);
      if (!chat.ok) {
        return NextResponse.json(
          { ok: false, code: chat.code, message: chat.message },
          { status: chat.status },
        );
      }
      const delivered = await deliverViewingPlanShare({
        plannerLeadId: access.lead.id,
        targetLeadId: parsed.data.targetLeadId ?? access.lead.id,
        workspaceId: access.workspaceId,
        agentId: access.userId,
        channel: parsed.data.channel,
        ctx: chat.ctx,
      });
      if (!delivered.ok) {
        return NextResponse.json(
          { ok: false, code: "SHARE_UNAVAILABLE", message: delivered.message },
          { status: delivered.status },
        );
      }
    }

    await logViewingShareActivity({
      leadId: parsed.data.targetLeadId ?? access.lead.id,
      agentId: access.userId,
      channel: parsed.data.channel,
    });

    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message },
      { status: 500 },
    );
  }
}
