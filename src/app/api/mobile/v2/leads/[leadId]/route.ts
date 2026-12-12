/**
 * Stage 4.4 — GET /api/mobile/v2/leads/[leadId]
 *
 * Workspace-scoped Mobile v2 Lead Detail API for HouzzatPRO Native CRM.
 *
 * TENANCY & AUTHORIZATION RULES:
 * - Requires a valid mobile_workspace_access token.
 * - Workspace authority is derived STRICTLY from validated token claim (wsId).
 * - Never accepts workspaceId from query params, body, headers, or hostname.
 * - Server re-validates that WorkspaceMember is ACTIVE in the database.
 * - Lead access requires lead.workspaceId === token.wsId.
 * - AGENT role: Can only access leads assigned to self (assignedAgentId === userId)
 *   or unassigned leads in the workspace pond (assignedAgentId === null).
 *   Cannot access another agent's assigned lead.
 * - OWNER / ADMIN role: Full workspace-wide lead visibility.
 * - Returns a compact, performance-optimized DTO avoiding oversized payloads.
 */

import { NextResponse } from "next/server";
import { displayedCrmClassification } from "@/lib/agent/lead-classification";
import { phoneVerificationTag } from "@/lib/crm/contact-verification";
import {
  prospectEmailLabel,
  prospectHasContact,
  prospectPhoneLabel,
} from "@/lib/agent/lead-prospect";
import { loadLeadAcquisition } from "@/lib/crm/load-lead-acquisition";
import { resolveEmailVerificationLabel } from "@/lib/crm/resolve-email-verification";
import { loadAuthorizedListingPreviews } from "@/lib/agent/customer-timeline";
import { loadMobileJourneyActivities } from "@/lib/crm/mobile-lead-journey";
import { prisma } from "@/lib/prisma";
import { authenticateMobileRequest } from "@/lib/mobile/v2/auth-guard";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ leadId: string }> },
) {
  try {
    const authResult = authenticateMobileRequest(request, "mobile_workspace_access");
    if (!authResult.ok) {
      return NextResponse.json(
        { ok: false, code: "AUTH_REQUIRED", message: authResult.error },
        { status: authResult.status },
      );
    }

    const { sub: userId, wsId: workspaceId } = authResult.payload;

    if (!workspaceId || authResult.payload.type !== "mobile_workspace_access") {
      return NextResponse.json(
        {
          ok: false,
          code: "WORKSPACE_FORBIDDEN",
          message: "A valid workspace session token is required to access lead details",
        },
        { status: 403 },
      );
    }

    const { leadId } = await context.params;
    if (!leadId) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Missing leadId parameter" },
        { status: 400 },
      );
    }

    // Validate server-authoritative ACTIVE membership
    const membership = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId,
        },
      },
      select: {
        role: true,
        status: true,
        workspace: {
          select: {
            status: true,
          },
        },
      },
    });

    if (
      !membership ||
      membership.status !== "ACTIVE" ||
      membership.workspace.status !== "ACTIVE"
    ) {
      return NextResponse.json(
        {
          ok: false,
          code: "WORKSPACE_FORBIDDEN",
          message: "Inactive or unauthorized workspace membership",
        },
        { status: 403 },
      );
    }

    const role = membership.role;

    // Single selective Prisma query with relations
    const lead = await prisma.lead.findUnique({
      where: {
        id: leadId,
      },
      select: {
        id: true,
        workspaceId: true,
        status: true,
        source: true,
        intent: true,
        isBuyer: true,
        isSeller: true,
        score: true,
        notes: true,
        listingMls: true,
        inquiryTag: true,
        assignedAgentId: true,
        firstRespondedAt: true,
        statusChangedAt: true,
        contactConsentAt: true,
        lostReason: true,
        winReason: true,
        utmSource: true,
        utmMedium: true,
        utmCampaign: true,
        captureContext: true,
        prospectName: true,
        prospectEmail: true,
        prospectPhone: true,
        prospectPhoneE164: true,
        prospectHomeAddress: true,
        prospectPhoneVerificationOverride: true,
        prospectPhoneVerificationOverrideAt: true,
        prospectPhoneVerificationOverrideValue: true,
        prospectEmailVerificationOverride: true,
        prospectEmailVerificationOverrideAt: true,
        prospectEmailVerificationOverrideValue: true,
        createdAt: true,
        updatedAt: true,
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            phoneE164: true,
            purchaseTimeframe: true,
            homeAddress: true,
            createdAt: true,
            caslConsentAt: true,
            emailAlertsEnabled: true,
            emailVerified: true,
            emailSystemVerifiedAt: true,
            emailVerificationMethod: true,
            phoneVerifiedAt: true,
            phoneOtpVerifiedAt: true,
            phoneVerificationOverride: true,
            phoneVerificationOverrideAt: true,
            phoneVerificationOverrideValue: true,
            emailVerificationOverride: true,
            emailVerificationOverrideAt: true,
            emailVerificationOverrideValue: true,
            emailUpdateRequestedAt: true,
            phoneUpdateRequestedAt: true,
          },
        },
        assignedAgent: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        activities: {
          // Keep first paint light — Conversations tab loads its own emails.
          take: 40,
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            type: true,
            body: true,
            createdAt: true,
            meta: true,
          },
        },
        _count: {
          select: {
            leadNotes: true,
            appointments: true,
            tasks: true,
            emailLogs: true,
          },
        },
      },
    });

    // Tenant boundary check: lead must exist and belong to the verified workspace
    if (!lead || lead.workspaceId !== workspaceId) {
      return NextResponse.json(
        {
          ok: false,
          code: "LEAD_NOT_FOUND",
          message: "Lead not found in current workspace",
        },
        { status: 404 },
      );
    }

    // Role-based visibility check
    if (role === "AGENT") {
      const isAssignedToAgent = lead.assignedAgentId === userId;
      const isPondLead = lead.assignedAgentId === null;

      if (!isAssignedToAgent && !isPondLead) {
        // Safe 404 to avoid leaking existence of other agents' private leads
        return NextResponse.json(
          {
            ok: false,
            code: "LEAD_NOT_FOUND",
            message: "Lead not found or access restricted",
          },
          { status: 404 },
        );
      }
    }

    const isPond = lead.assignedAgentId === null;
    const [acquisition, journey, emailVerification] = await Promise.all([
      loadLeadAcquisition({
        customerId: lead.customer?.id ?? null,
        createdAt: lead.createdAt,
        utmSource: lead.utmSource,
        utmMedium: lead.utmMedium,
        utmCampaign: lead.utmCampaign,
        listingMls: lead.listingMls,
        captureContext: lead.captureContext,
      }),
      lead.customer
        ? loadMobileJourneyActivities(lead.customer.id)
        : Promise.resolve([]),
      lead.customer
        ? resolveEmailVerificationLabel({
            leadId: lead.id,
            email: lead.customer.email,
            emailVerifiedAt: lead.customer.emailVerified,
            emailSystemVerifiedAt: lead.customer.emailSystemVerifiedAt,
            method: lead.customer.emailVerificationMethod,
            override: lead.customer.emailVerificationOverride,
            overrideAt: lead.customer.emailVerificationOverrideAt,
            overrideValue: lead.customer.emailVerificationOverrideValue,
          })
        : Promise.resolve(undefined),
    ]);
    const listingPreviews = await loadAuthorizedListingPreviews(
      journey.flatMap((item) => (item.mlsNumber ? [item.mlsNumber] : [])),
    );
    const journeyWithListings = journey.map((item) => {
      if (!item.mlsNumber) return item;
      const listing = listingPreviews.get(item.mlsNumber);
      return listing ? { ...item, listing } : item;
    });

    const formattedLead = {
      id: lead.id,
      status: lead.status,
      source: lead.source,
      intent: lead.intent,
      score: lead.score,
      inquiryTag: lead.inquiryTag,
      notes: lead.notes,
      listingMls: lead.listingMls,
      firstRespondedAt: lead.firstRespondedAt ? lead.firstRespondedAt.toISOString() : null,
      statusChangedAt: lead.statusChangedAt.toISOString(),
      contactConsentAt: lead.contactConsentAt ? lead.contactConsentAt.toISOString() : null,
      lostReason: lead.lostReason,
      winReason: lead.winReason,
      utmSource: lead.utmSource,
      utmCampaign: lead.utmCampaign,
      acquisition,
      createdAt: lead.createdAt.toISOString(),
      updatedAt: lead.updatedAt.toISOString(),
      customer: lead.customer
        ? {
            id: lead.customer.id,
            accountLinked: true,
            name: lead.customer.name,
            email: lead.customer.email,
            phone: lead.customer.phone,
            phoneE164: lead.customer.phoneE164,
            ...displayedCrmClassification(lead),
            purchaseTimeframe: lead.customer.purchaseTimeframe,
            homeAddress: lead.customer.homeAddress,
            createdAt: lead.customer.createdAt.toISOString(),
            caslConsentAt: lead.customer.caslConsentAt
              ? lead.customer.caslConsentAt.toISOString()
              : null,
            emailAlertsEnabled: lead.customer.emailAlertsEnabled,
            emailVerified: Boolean(lead.customer.emailVerified),
            phoneVerification: phoneVerificationTag({
              phone: lead.customer.phone,
              phoneOtpVerifiedAt: lead.customer.phoneOtpVerifiedAt,
              phoneVerifiedAt: lead.customer.phoneVerifiedAt,
              override: lead.customer.phoneVerificationOverride,
              overrideAt: lead.customer.phoneVerificationOverrideAt,
              overrideValue: lead.customer.phoneVerificationOverrideValue,
            }),
            emailVerification,
            emailUpdateRequestedAt: lead.customer.emailUpdateRequestedAt
              ? lead.customer.emailUpdateRequestedAt.toISOString()
              : null,
            phoneUpdateRequestedAt: lead.customer.phoneUpdateRequestedAt
              ? lead.customer.phoneUpdateRequestedAt.toISOString()
              : null,
          }
        : prospectHasContact(lead)
          ? {
              id: `prospect:${lead.id}`,
              accountLinked: false as const,
              name: lead.prospectName,
              email: lead.prospectEmail,
              phone: lead.prospectPhone,
              phoneE164: lead.prospectPhoneE164,
              ...displayedCrmClassification(lead),
              homeAddress: lead.prospectHomeAddress,
              createdAt: lead.createdAt.toISOString(),
              caslConsentAt: null,
              emailAlertsEnabled: false,
              emailVerified: false,
              ...(prospectPhoneLabel(lead)
                ? { phoneVerification: prospectPhoneLabel(lead) }
                : {}),
              ...(prospectEmailLabel(lead)
                ? { emailVerification: prospectEmailLabel(lead) }
                : {}),
            }
          : null,
      assignedAgent: lead.assignedAgent
        ? {
            id: lead.assignedAgent.id,
            name: lead.assignedAgent.name,
            email: lead.assignedAgent.email,
          }
        : null,
      isPond,
      recentActivities: (() => {
        const mapped = lead.activities.map((act) => {
          const meta =
            act.meta && typeof act.meta === "object" && !Array.isArray(act.meta)
              ? (act.meta as Record<string, unknown>)
              : null;
          const pinned = meta?.pinned === true;
          const noteId =
            typeof meta?.noteId === "string" && meta.noteId.trim()
              ? meta.noteId.trim()
              : undefined;
          return {
            id: act.id,
            type: act.type,
            body: act.body,
            createdAt: act.createdAt.toISOString(),
            // Stage 4.5.2 — expose canonical LeadNote pin (stored on activity meta)
            ...(pinned ? { pinned: true as const } : {}),
            ...(noteId ? { noteId } : {}),
          };
        });
        // Float pinned notes to top (web CrmTimeline / customer-timeline parity)
        const seen = new Set(mapped.map((item) => item.id));
        const journeyItems = journeyWithListings.filter((item) => !seen.has(item.id));
        const combined = [...mapped, ...journeyItems].sort((a, b) =>
          a.createdAt < b.createdAt ? 1 : -1,
        );
        const pinnedItems = combined.filter((a) => "pinned" in a && a.pinned);
        const rest = combined.filter((a) => !("pinned" in a && a.pinned));
        return [...pinnedItems, ...rest];
      })(),
      counts: {
        notes: lead._count.leadNotes,
        appointments: lead._count.appointments,
        tasks: lead._count.tasks,
        emails: lead._count.emailLogs,
      },
      // Conversations tab fetches its own list — omit heavy email bodies here.
      emails: [],
    };

    return NextResponse.json({
      ok: true,
      lead: formattedLead,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json(
      {
        ok: false,
        code: "SERVER_ERROR",
        message,
      },
      { status: 500 },
    );
  }
}
