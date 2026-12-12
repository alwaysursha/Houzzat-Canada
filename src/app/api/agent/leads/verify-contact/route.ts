import { NextResponse } from "next/server";
import { z } from "zod";
import { canAccessLead, requireAgentContextFromRequest } from "@/lib/agent";
import { applyAgentContactVerification } from "@/lib/crm/agent-contact-verification";
import { applyVerificationOverride } from "@/lib/crm/apply-verification-override";
import { applyProspectVerification } from "@/lib/agent/lead-prospect";
import { prisma } from "@/lib/prisma";

const schema = z
  .object({
    leadId: z.string().min(1),
    channel: z.enum(["email", "phone"]),
    verified: z.boolean().optional(),
    action: z.enum(["verified", "unverified", "invalid"]).optional(),
    reason: z.string().max(200).optional(),
  })
  .refine((value) => value.action != null || typeof value.verified === "boolean");

export async function POST(request: Request) {
  const ctx = await requireAgentContextFromRequest(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const lead = await prisma.lead.findUnique({
    where: { id: parsed.data.leadId },
    select: {
      id: true,
      organizationId: true,
      workspaceId: true,
      assignedAgentId: true,
      customerId: true,
    },
  });

  if (!lead || !canAccessLead(ctx, lead)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (!lead.customerId) {
    const action =
      parsed.data.action ??
      (parsed.data.verified === true ? "verified" : "unverified");
    try {
      const result = await applyProspectVerification({
        leadId: lead.id,
        agentId: ctx.user.id,
        channel: parsed.data.channel,
        action,
        reason: parsed.data.reason,
      });
      return NextResponse.json({ ok: true, ...result });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Not found";
      const status = message === "Lead not found" ? 404 : 400;
      return NextResponse.json({ error: message }, { status });
    }
  }

  if (parsed.data.action) {
    const result = await applyVerificationOverride({
      leadId: lead.id,
      customerId: lead.customerId,
      agentId: ctx.user.id,
      channel: parsed.data.channel,
      action: parsed.data.action,
      reason: parsed.data.reason,
    });
    return NextResponse.json({ ok: true, ...result });
  }

  if (typeof parsed.data.verified !== "boolean") {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const verified = parsed.data.verified === true;
  const accountBody =
    parsed.data.channel === "email"
      ? verified
        ? "Account set to Verified Unlocked by agent"
        : "Account set to Unverified by agent"
      : `phone ${verified ? "verified" : "unverified"} by agent`;

  await applyAgentContactVerification({
    leadId: lead.id,
    customerId: lead.customerId,
    agentId: ctx.user.id,
    agentName: ctx.user.name ?? null,
    channel: parsed.data.channel,
    verified,
    accountBody,
  });

  return NextResponse.json({ ok: true });
}
