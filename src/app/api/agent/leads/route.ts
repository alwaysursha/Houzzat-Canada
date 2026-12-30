import { NextResponse } from "next/server";
import { z } from "zod";
import type { LeadStatus } from "@prisma/client";
import { canAccessLead, requireAgentContextFromRequest } from "@/lib/agent";
import { parseAdvancedLeadRequest } from "@/lib/agent/advanced-lead-request";
import { advancedLeadV2EnabledForAgent } from "@/lib/agent/advanced-lead-flag";
import {
  createAdvancedManualLead,
  duplicateResponse,
} from "@/lib/agent/create-advanced-manual-lead";
import { sendAdvancedLeadWelcomeEmail } from "@/lib/agent/advanced-lead-welcome-send";
import {
  isLeadAlreadyExistsError,
  visibleDuplicateMatches,
} from "@/lib/agent/advanced-lead-duplicates";
import { createPhoneOnlyProspectLead } from "@/lib/agent/create-phone-only-lead";
import { LEAD_CONTACT_ATTESTATION } from "@/lib/agent/advanced-lead-request";
import { createManualLead } from "@/lib/agent/create-manual-lead";
import { resolveLeadImportOwnership } from "@/lib/agent/lead-import-ownership";
import { CALL_NEW_LEAD_TASK_TITLE } from "@/lib/agent/lead-intake";
import { LEAD_STATUS_ZOD } from "@/lib/agent/pipeline";
import {
  cancelOpenAgentTasksByTitleHttpSafe,
  createCallNewLeadTaskHttpSafe,
  onLeadAttemptedContactHttpSafe,
} from "@/lib/mobile/v2/lead-write-effects";
import { notifyLeadAssignedToAgent } from "@/lib/notifications/staff-events";
import { suppressOptionalEmailForLead } from "@/lib/crm/unsubscribe-lead";
import { applyPipelineAutomationOnStatusChange } from "@/lib/marketing/pipeline";
import { prisma } from "@/lib/prisma";
import { isInvalidContactPhoneError } from "@/lib/sms/e164";
import { isAmbiguousLeadIdentityError } from "@/lib/agent/lead-identity";
import { detectClientWorkspaceOverride } from "@/lib/tenancy/public-lead-workspace";

const patchSchema = z.object({
  leadId: z.string().min(1),
  status: z.enum(LEAD_STATUS_ZOD).optional(),
  claim: z.boolean().optional(),
  notes: z.string().max(5000).optional(),
  lostReason: z.string().max(500).optional(),
  winReason: z.string().max(500).optional(),
  assignedAgentId: z.string().nullable().optional(),
  unsubscribeReason: z.string().max(200).optional(),
});

const createSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a first name.").max(120),
    email: z.string().trim().max(200).optional(),
    phone: z.string().trim().max(40).optional(),
    attestation: z
      .object({
        confirmed: z.literal(true),
        statement: z.literal(LEAD_CONTACT_ATTESTATION),
      })
      .optional(),
  })
  .superRefine((value, ctx) => {
    const email = value.email?.trim() ?? "";
    const phone = value.phone?.trim() ?? "";
    if (email && !z.string().email().safeParse(email).success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["email"],
        message: "Enter a valid email address.",
      });
    }
    if (!email && !phone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["email"],
        message: "Enter a valid email address or phone number.",
      });
    }
  });

export async function POST(request: Request) {
  const ctx = await requireAgentContextFromRequest(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const json = await request.json().catch(() => null);
  if (json && typeof json === "object" && !Array.isArray(json)) {
    const spoof = detectClientWorkspaceOverride(
      json as Record<string, unknown>,
    );
    if (spoof) {
      return NextResponse.json(
        { error: "Do not send workspace or tenant fields." },
        { status: 400 },
      );
    }
  }

  const ownership = resolveLeadImportOwnership(ctx);
  if (!ownership.ok) {
    return NextResponse.json(
      { error: ownership.error },
      { status: ownership.status },
    );
  }

  if (!advancedLeadV2EnabledForAgent(ctx.user.email)) {
    const parsed = createSchema.safeParse(json);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message || "Invalid payload";
      return NextResponse.json({ error: message }, { status: 400 });
    }

    try {
      const email = parsed.data.email?.trim() || "";
      if (!email) {
        if (!ownership.workspaceId) {
          return NextResponse.json({ error: "Workspace required." }, { status: 403 });
        }
        if (!parsed.data.attestation) {
          return NextResponse.json(
            { error: "Confirm that you have documented permission to contact this lead." },
            { status: 400 },
          );
        }
        const created = await createPhoneOnlyProspectLead({
          organizationId: ownership.organizationId,
          workspaceId: ownership.workspaceId,
          agentId: ctx.user.id,
          request: {
            name: parsed.data.name,
            phone: parsed.data.phone,
            attestation: parsed.data.attestation,
            profiles: { buyer: true, seller: false },
          },
        });
        return NextResponse.json({ ok: true, leadId: created.leadId });
      }
      const { leadId } = await createManualLead({
        name: parsed.data.name,
        email,
        phone: parsed.data.phone,
        organizationId: ownership.organizationId,
        workspaceId: ownership.workspaceId,
        agentId: ctx.user.id,
      });

      return NextResponse.json({ ok: true, leadId });
    } catch (error) {
      if (isInvalidContactPhoneError(error)) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      if (isLeadAlreadyExistsError(error)) {
        const matches = visibleDuplicateMatches(error.matches, (match) =>
          canAccessLead(ctx, {
            organizationId: ownership.organizationId,
            workspaceId: ownership.workspaceId,
            assignedAgentId: match.assignedAgentId,
          }),
        );
        return NextResponse.json(duplicateResponse(matches), { status: 409 });
      }
      if (isAmbiguousLeadIdentityError(error)) {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
      throw error;
    }
  }

  const parsed = parseAdvancedLeadRequest(json);
  if (!parsed.ok) {
    return NextResponse.json(
      { ok: false, error: parsed.message, message: parsed.message, code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }
  if (!ownership.workspaceId) {
    return NextResponse.json(
      { ok: false, error: "Workspace required.", message: "Workspace required." },
      { status: 403 },
    );
  }

  try {
    const result = await createAdvancedManualLead({
      organizationId: ownership.organizationId,
      workspaceId: ownership.workspaceId,
      agentId: ctx.user.id,
      request: parsed.value,
    });
    const welcomeEmail =
      parsed.value.email && result.customerId
        ? await sendAdvancedLeadWelcomeEmail({
            requested: parsed.value.sendWelcomeEmail === true,
            email: parsed.value.email,
            name: parsed.value.name,
            attestationConfirmed: parsed.value.attestation.confirmed,
            profiles: result.profiles,
            workspaceId: ownership.workspaceId,
            leadId: result.leadId,
            customerId: result.customerId,
            agentId: ctx.user.id,
            organizationId: ownership.organizationId,
          })
        : "skipped";
    return NextResponse.json({ ok: true, ...result, welcomeEmail });
  } catch (error) {
    if (isInvalidContactPhoneError(error)) {
      return NextResponse.json(
        { ok: false, error: error.message, message: error.message, code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }
    if (isLeadAlreadyExistsError(error)) {
      const matches = visibleDuplicateMatches(error.matches, (match) =>
        canAccessLead(ctx, {
          organizationId: ownership.organizationId,
          workspaceId: ownership.workspaceId,
          assignedAgentId: match.assignedAgentId,
        }),
      );
      return NextResponse.json(duplicateResponse(matches), { status: 409 });
    }
    if (isAmbiguousLeadIdentityError(error)) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    throw error;
  }
}

export async function PATCH(request: Request) {
  const ctx = await requireAgentContextFromRequest(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const lead = await prisma.lead.findUnique({
    where: { id: parsed.data.leadId },
  });
  if (!lead || !canAccessLead(ctx, lead)) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  const data: {
    status?: LeadStatus;
    statusChangedAt?: Date;
    assignedAgentId?: string | null;
    notes?: string;
    lostReason?: string | null;
    winReason?: string | null;
    organizationId?: string;
    firstRespondedAt?: Date;
  } = {};

  if (parsed.data.status && parsed.data.status !== lead.status) {
    data.status = parsed.data.status;
    data.statusChangedAt = new Date();
  }
  if (parsed.data.claim) {
    data.assignedAgentId = ctx.user.id;
    data.organizationId = lead.organizationId ?? ctx.organizationId;
  }
  if (parsed.data.assignedAgentId !== undefined) {
    if (!ctx.canSeeTeamLeads) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    data.assignedAgentId = parsed.data.assignedAgentId;
  }
  if (parsed.data.notes != null) data.notes = parsed.data.notes;
  if (parsed.data.lostReason) data.lostReason = parsed.data.lostReason;
  if (parsed.data.winReason) data.winReason = parsed.data.winReason;

  // Response time = NEW_LEAD → ATTEMPTED_CONTACT only (not claim/note/other status).
  const movedToAttempted =
    parsed.data.status === "ATTEMPTED_CONTACT" &&
    lead.status === "NEW_LEAD" &&
    !lead.firstRespondedAt;
  if (movedToAttempted) {
    data.firstRespondedAt = new Date();
  }

  if (
    parsed.data.status === "UNSUBSCRIBED" &&
    lead.status !== "UNSUBSCRIBED" &&
    lead.customerId &&
    lead.workspaceId
  ) {
    await suppressOptionalEmailForLead({
      leadId: lead.id,
      customerId: lead.customerId,
      workspaceId: lead.workspaceId,
      actorUserId: ctx.user.id,
      previousStatus: lead.status,
      reason: parsed.data.unsubscribeReason,
    });
  }

  try {
    // HTTP-mode safe: flat lead update, then a separate activity create.
    // Nested activities.create wraps an internal transaction PrismaNeonHttp rejects.
    const updated =
      Object.keys(data).length > 0
        ? await prisma.lead.update({
            where: { id: lead.id },
            data,
          })
        : lead;

    await prisma.leadActivity.create({
      data: {
        leadId: lead.id,
        userId: ctx.user.id,
        type: parsed.data.claim
          ? "claimed"
          : parsed.data.assignedAgentId !== undefined
            ? "reassigned"
            : parsed.data.status
              ? "status_change"
              : "note",
        body:
          parsed.data.notes ??
          parsed.data.lostReason ??
          parsed.data.winReason ??
          parsed.data.status ??
          "updated",
        meta: {
          status: parsed.data.status,
          claim: parsed.data.claim,
          lostReason: parsed.data.lostReason,
          winReason: parsed.data.winReason,
        },
      },
    });

    const nextAssignee =
      data.assignedAgentId !== undefined
        ? data.assignedAgentId
        : lead.assignedAgentId;
    const organizationId =
      data.organizationId ?? lead.organizationId ?? ctx.organizationId;

    if (
      nextAssignee &&
      (parsed.data.claim || parsed.data.assignedAgentId !== undefined) &&
      nextAssignee !== lead.assignedAgentId
    ) {
      await createCallNewLeadTaskHttpSafe({
        leadId: lead.id,
        assigneeId: nextAssignee,
        organizationId,
        createdById: ctx.user.id,
      });
      if (nextAssignee !== ctx.user.id) {
        notifyLeadAssignedToAgent(nextAssignee, {
          leadId: lead.id,
          label: lead.listingMls
            ? `MLS® ${lead.listingMls}`
            : "A lead was assigned to you",
        });
      }
    }

    // Attempted Contact → leave Call New Leads, create 24h follow-up reminder.
    if (
      parsed.data.status === "ATTEMPTED_CONTACT" &&
      lead.status !== "ATTEMPTED_CONTACT"
    ) {
      const reminderAssignee = nextAssignee ?? ctx.user.id;
      if (reminderAssignee && organizationId) {
        await onLeadAttemptedContactHttpSafe({
          leadId: lead.id,
          assigneeId: reminderAssignee,
          organizationId,
          createdById: ctx.user.id,
        });
        // Keep ownership on the agent who attempted contact.
        if (!lead.assignedAgentId && !data.assignedAgentId) {
          await prisma.lead.update({
            where: { id: lead.id },
            data: { assignedAgentId: reminderAssignee },
          });
        }
      }
    } else if (
      parsed.data.status &&
      parsed.data.status !== "NEW_LEAD" &&
      lead.status === "NEW_LEAD"
    ) {
      await cancelOpenAgentTasksByTitleHttpSafe(
        lead.id,
        CALL_NEW_LEAD_TASK_TITLE,
      );
    }

    if (parsed.data.status && parsed.data.status !== lead.status && lead.workspaceId) {
      try {
        await applyPipelineAutomationOnStatusChange({
          workspaceId: lead.workspaceId,
          leadId: lead.id,
          previousStatus: lead.status,
          nextStatus: parsed.data.status,
        });
      } catch (error) {
        console.error("[marketing:pipeline]", error);
      }
    }

    return NextResponse.json({ ok: true, lead: updated });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Could not update lead";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
