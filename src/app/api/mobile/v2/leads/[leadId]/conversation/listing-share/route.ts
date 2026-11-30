/**
 * Mobile v2 — POST /api/mobile/v2/leads/[leadId]/conversation/listing-share
 *
 * Sends the same LISTING_SHARE card as the web chat picker.
 * Workspace comes from the bearer token, not the request body.
 */

import { NextResponse } from "next/server";
import {
  agentListingShareRequestSchema,
  sendAgentLeadListingShare,
} from "@/lib/conversations/agent-conversation-listing-share";
import { parseJsonText } from "@/lib/http/json-body";
import { authorizeMobileChatContext } from "@/lib/mobile/v2/chat-context";
import { prisma } from "@/lib/prisma";
import { resolveWorkspaceListingEntitlement } from "@/lib/tenancy/listing-entitlement/resolve";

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

    const parsedJson = parseJsonText(await request.text());
    if (parsedJson.parse !== "ok") {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid payload" },
        { status: 400 },
      );
    }
    const parsed = agentListingShareRequestSchema.safeParse(parsedJson.data);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid payload" },
        { status: 400 },
      );
    }

    const entitlement = await resolveWorkspaceListingEntitlement({
      trustedWorkspaceId: access.workspaceId,
      prisma,
    });
    const { leadId } = await params;
    const result = await sendAgentLeadListingShare(
      prisma as never,
      access.ctx,
      leadId,
      parsed.data,
      { entitlement, entitlementFilteringEnabled: true },
    );

    if (!result.ok) {
      if (result.reason === "FORBIDDEN" || result.reason === "LISTING_FORBIDDEN") {
        return NextResponse.json(
          { ok: false, code: "WORKSPACE_FORBIDDEN", message: "This property can’t be shared." },
          { status: 403 },
        );
      }
      if (result.reason === "INVALID_BODY") {
        return NextResponse.json(
          { ok: false, code: "VALIDATION_ERROR", message: "Invalid payload" },
          { status: 400 },
        );
      }
      if (result.reason === "LISTING_NOT_FOUND" || result.reason === "LEAD_NOT_FOUND") {
        return NextResponse.json(
          { ok: false, code: "NOT_FOUND", message: "Property not found." },
          { status: 404 },
        );
      }
      if (result.reason === "IDEMPOTENCY_CONFLICT") {
        return NextResponse.json(
          { ok: false, code: "VALIDATION_ERROR", message: "This property was already sent." },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { ok: false, code: "SERVER_ERROR", message: "Couldn’t send the property." },
        { status: 500 },
      );
    }

    return NextResponse.json({ ok: true, data: result.data });
  } catch {
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message: "Couldn’t send the property." },
      { status: 500 },
    );
  }
}
