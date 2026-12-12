/**
 * Stage 4.5.3 — POST /api/mobile/v2/leads/[leadId]/verify-contact
 *
 * Mirrors POST /api/agent/leads/verify-contact for native CRM.
 * Workspace authority: token.wsId ONLY (authorizeMobileLeadAccess).
 * HTTP-mode safe: flat Prisma writes only.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { applyAgentContactVerification } from "@/lib/crm/agent-contact-verification";
import { applyVerificationOverride } from "@/lib/crm/apply-verification-override";
import { applyProspectVerification } from "@/lib/agent/lead-prospect";
import { authorizeMobileLeadAccess } from "@/lib/mobile/v2/lead-access";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const schema = z
  .object({
    channel: z.enum(["email", "phone"]),
    verified: z.boolean().optional(),
    action: z.enum(["verified", "unverified", "invalid"]).optional(),
    reason: z.string().max(200).optional(),
  })
  .refine((value) => value.action != null || typeof value.verified === "boolean");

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
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid JSON body" },
        { status: 400 },
      );
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "VALIDATION_ERROR",
          message: "Invalid verify-contact payload",
        },
        { status: 400 },
      );
    }

    const lead = await prisma.lead.findUnique({
      where: { id: access.lead.id },
      select: { id: true, customerId: true },
    });

    if (!lead?.customerId) {
      const action =
        parsed.data.action ??
        (parsed.data.verified === true ? "verified" : "unverified");
      try {
        const result = await applyProspectVerification({
          leadId: lead?.id ?? access.lead.id,
          agentId: access.userId,
          channel: parsed.data.channel,
          action,
          reason: parsed.data.reason,
        });
        return NextResponse.json({ ok: true, ...result });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Lead not found";
        const missing = message === "Lead not found";
        return NextResponse.json(
          {
            ok: false,
            code: missing ? "LEAD_NOT_FOUND" : "VALIDATION_ERROR",
            message,
          },
          { status: missing ? 404 : 400 },
        );
      }
    }

    if (parsed.data.action) {
      const result = await applyVerificationOverride({
        leadId: lead.id,
        customerId: lead.customerId,
        agentId: access.userId,
        channel: parsed.data.channel,
        action: parsed.data.action,
        reason: parsed.data.reason,
      });
      return NextResponse.json({ ok: true, ...result });
    }

    const verified = parsed.data.verified === true;
    const accountBody =
      parsed.data.channel === "email"
        ? verified
          ? "Account set to Verified Unlocked by agent"
          : "Account set to Unverified by agent"
        : `phone ${verified ? "verified" : "unverified"} by agent`;

    const agent = await prisma.user.findUnique({
      where: { id: access.userId },
      select: { name: true },
    });

    await applyAgentContactVerification({
      leadId: lead.id,
      customerId: lead.customerId,
      agentId: access.userId,
      agentName: agent?.name ?? null,
      channel: parsed.data.channel,
      verified,
      accountBody,
    });

    return NextResponse.json({
      ok: true,
      channel: parsed.data.channel,
      verified,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message },
      { status: 500 },
    );
  }
}
