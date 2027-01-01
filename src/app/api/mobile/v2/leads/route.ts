/**
 * GET /api/mobile/v2/leads and POST /api/mobile/v2/leads.
 *
 * Workspace-scoped Mobile v2 Leads API for HouzzatPRO Native CRM.
 * POST creates a lead with the production Advanced Lead V2 service.
 * The workspace comes from the mobile session, never from the body.
 *
 * TENANCY & AUTHORIZATION RULES:
 * - Requires a valid mobile_workspace_access token.
 * - Workspace authority is derived STRICTLY from validated token claim (wsId).
 * - Never accepts workspaceId from query param, body, headers, or hostname.
 * - Server re-validates that WorkspaceMember is ACTIVE in the database.
 * - AGENT role: Can access leads assigned to them (assignedAgentId == userId)
 *   and unassigned leads in the workspace pond (assignedAgentId == null).
 * - OWNER / ADMIN role: Can access all leads in the workspace.
 * - Supports server-side pagination (limit, page), status filtering, search,
 *   view (all|mine|pond), and sort (default: lastLogin desc — web CRM parity).
 */

import { NextResponse } from "next/server";
import { LeadStatus } from "@prisma/client";
import { sendAdvancedLeadWelcomeEmail } from "@/lib/agent/advanced-lead-welcome-send";
import { createAdvancedManualLead } from "@/lib/agent/create-advanced-manual-lead";
import { computeHotnessMap } from "@/lib/agent/hotness";
import { loadLeadsDashboardEngagement } from "@/lib/agent/leads-dashboard";
import { phoneVerificationTag } from "@/lib/crm/contact-verification";
import { resolveEmailVerificationLabels } from "@/lib/crm/resolve-email-verification";
import { displayedCrmClassification } from "@/lib/agent/lead-classification";
import {
  prospectEmailLabel,
  prospectHasContact,
  prospectPhoneLabel,
} from "@/lib/agent/lead-prospect";
import { selectPrimaryLeadsByCustomer } from "@/lib/agent/select-primary-leads-by-customer";
import { handleMobileAdvancedLeadCreate } from "@/lib/mobile/v2/create-manual-lead";
import { authorizeMobileWorkspaceAccess } from "@/lib/mobile/v2/workspace-access";
import { prisma } from "@/lib/prisma";
import { authenticateMobileRequest } from "@/lib/mobile/v2/auth-guard";
import { resolveOrganizationForWorkspaceLeadDesk } from "@/lib/workspace-lead-desk";

export const runtime = "nodejs";

const VALID_LEAD_STATUSES = new Set<string>(Object.values(LeadStatus));

const SORT_KEYS = [
  "lastLogin",
  "updated",
  "created",
  "score",
  "name",
  "status",
  "priority",
] as const;
type LeadSortKey = (typeof SORT_KEYS)[number];

const PIPELINE_STATUS_ORDER: Record<string, number> = {
  NEW_LEAD: 0,
  ATTEMPTED_CONTACT: 1,
  CONTACTED: 2,
  APPT_SET: 3,
  APPT_MET: 4,
  ACTIVE_CLIENT: 5,
  PENDING_CLIENT: 6,
  PAST_CLIENT: 7,
  UNSUBSCRIBED: 8,
};

function parseSort(raw: string | null): LeadSortKey {
  const v = (raw || "lastLogin").trim();
  return (SORT_KEYS as readonly string[]).includes(v)
    ? (v as LeadSortKey)
    : "lastLogin";
}

export async function GET(request: Request) {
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
          message: "A valid workspace session token is required to access leads",
        },
        { status: 403 },
      );
    }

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
    const url = new URL(request.url);

    const limitParam = parseInt(url.searchParams.get("limit") || "25", 10);
    const limit =
      Number.isFinite(limitParam) && limitParam > 0
        ? Math.min(limitParam, 100)
        : 25;
    const pageParam = parseInt(url.searchParams.get("page") || "1", 10);
    const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;
    const skip = (page - 1) * limit;

    const viewParam = url.searchParams.get("view")?.trim().toLowerCase();
    const sortKey = parseSort(url.searchParams.get("sort"));
    const sortDir =
      url.searchParams.get("dir")?.trim().toLowerCase() === "asc"
        ? "asc"
        : "desc";

    const statusParam = url.searchParams.get("status")?.trim().toUpperCase();
    const statusFilter: LeadStatus | null =
      statusParam && VALID_LEAD_STATUSES.has(statusParam)
        ? (statusParam as LeadStatus)
        : null;

    const searchQuery = (
      url.searchParams.get("search") ||
      url.searchParams.get("q") ||
      ""
    ).trim();

    const whereConditions: Record<string, unknown> = {
      workspaceId,
    };

    if (role === "AGENT") {
      if (viewParam === "pond") {
        whereConditions.assignedAgentId = null;
      } else if (viewParam === "mine") {
        whereConditions.assignedAgentId = userId;
      } else {
        whereConditions.OR = [
          { assignedAgentId: userId },
          { assignedAgentId: null },
        ];
      }
    } else if (role === "OWNER" || role === "ADMIN") {
      if (viewParam === "mine") {
        whereConditions.assignedAgentId = userId;
      } else if (viewParam === "pond") {
        whereConditions.assignedAgentId = null;
      }
    } else {
      return NextResponse.json(
        {
          ok: false,
          code: "WORKSPACE_FORBIDDEN",
          message: "Unsupported role for leads access",
        },
        { status: 403 },
      );
    }

    if (statusFilter) {
      whereConditions.status = statusFilter;
    }

    if (searchQuery.length > 0) {
      const searchOr = [
        { customer: { name: { contains: searchQuery, mode: "insensitive" } } },
        { customer: { email: { contains: searchQuery, mode: "insensitive" } } },
        { customer: { phone: { contains: searchQuery, mode: "insensitive" } } },
        { prospectName: { contains: searchQuery, mode: "insensitive" } },
        { prospectEmail: { contains: searchQuery, mode: "insensitive" } },
        { prospectPhone: { contains: searchQuery, mode: "insensitive" } },
      ];

      if (whereConditions.OR) {
        whereConditions.AND = [
          { OR: whereConditions.OR },
          { OR: searchOr },
        ];
        delete whereConditions.OR;
      } else {
        whereConditions.OR = searchOr;
      }
    }

    // Collapse + memory sort share a capped cohort so pagination stays stable.
    const intelParam = url.searchParams.get("intel")?.trim().toUpperCase() || null;
    const needsMemorySort =
      sortKey === "lastLogin" ||
      sortKey === "name" ||
      sortKey === "status" ||
      sortKey === "priority" ||
      Boolean(intelParam);
    const dbOrderBy =
      sortKey === "created"
        ? [{ createdAt: sortDir as "asc" | "desc" }]
        : sortKey === "score"
          ? [
              { score: sortDir as "asc" | "desc" },
              { updatedAt: "desc" as const },
            ]
          : sortKey === "updated"
            ? [
                { updatedAt: sortDir as "asc" | "desc" },
                { createdAt: "desc" as const },
              ]
            : [
                { updatedAt: "desc" as const },
                { createdAt: "desc" as const },
              ];
    const [fetchedLeads] = await Promise.all([
      prisma.lead.findMany({
        where: whereConditions,
        orderBy: dbOrderBy,
        take: 500,
        select: {
          id: true,
          status: true,
          source: true,
          intent: true,
          isBuyer: true,
          isSeller: true,
          workspaceId: true,
          inquiryTag: true,
          score: true,
          customerId: true,
          prospectName: true,
          prospectEmail: true,
          prospectPhone: true,
          prospectPhoneE164: true,
          prospectPhoneVerificationOverride: true,
          prospectPhoneVerificationOverrideAt: true,
          prospectPhoneVerificationOverrideValue: true,
          prospectEmailVerificationOverride: true,
          prospectEmailVerificationOverrideAt: true,
          prospectEmailVerificationOverrideValue: true,
          createdAt: true,
          updatedAt: true,
          statusChangedAt: true,
          firstRespondedAt: true,
          customer: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              phoneE164: true,
              createdAt: true,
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
            },
          },
          assignedAgent: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      }),
    ]);

    const leads = selectPrimaryLeadsByCustomer(fetchedLeads);

    const engagement = await loadLeadsDashboardEngagement(
      leads.map((lead) => lead.customerId).filter((id): id is string => Boolean(id)),
      leads.map((lead) => lead.id),
    );
    const hotMap = await computeHotnessMap(
      leads.map((l) => ({
        id: l.id,
        customerId: l.customerId,
        status: l.status,
        score: l.score,
        createdAt: l.createdAt,
        firstRespondedAt: l.firstRespondedAt,
        workspaceId: l.workspaceId,
        source: l.source,
        inquiryTag: l.inquiryTag,
        intent: l.intent,
        isBuyer: l.isBuyer,
        isSeller: l.isSeller,
      })),
    );

    type Row = {
      id: string;
      status: string;
      source: string;
      intent: string;
      score: number;
      createdAt: string;
      updatedAt: string;
      statusChangedAt: string;
      lastSeenAt: string | null;
      isOnline: boolean;
      hotness: number;
      classification: string;
      reactivated: boolean;
      followUpUrgency: number;
      customer: {
        id: string;
        name: string | null;
        email: string | null;
        phone: string | null;
        phoneE164: string | null;
        isBuyer: boolean;
        isSeller: boolean;
        createdAt: string;
        emailVerified: boolean;
        phoneVerification?: string;
        emailVerification?: string;
      } | null;
      engagement?: {
        views: number;
        saved: number;
        fav: number;
        inq: number;
      };
      assignedAgent: {
        id: string;
        name: string | null;
        email: string | null;
      } | null;
      _sortName: string;
    };

    const emailLabels = await resolveEmailVerificationLabels(
      leads.flatMap((lead) =>
        lead.customer
          ? [
              {
                leadId: lead.id,
                email: lead.customer.email,
                emailVerifiedAt: lead.customer.emailVerified,
                emailSystemVerifiedAt: lead.customer.emailSystemVerifiedAt,
                method: lead.customer.emailVerificationMethod,
                override: lead.customer.emailVerificationOverride,
                overrideAt: lead.customer.emailVerificationOverrideAt,
                overrideValue: lead.customer.emailVerificationOverrideValue,
              },
            ]
          : [],
      ),
    );

    let rows: Row[] = leads.map((lead) => {
      const hot = hotMap.get(lead.id);
      return {
        id: lead.id,
        status: lead.status,
        source: lead.source,
        intent: lead.intent,
        score: lead.score,
        createdAt: lead.createdAt.toISOString(),
        updatedAt: lead.updatedAt.toISOString(),
        statusChangedAt: lead.statusChangedAt.toISOString(),
        lastSeenAt: hot?.lastSeenAt?.toISOString() ?? null,
        isOnline: Boolean(hot?.isOnline),
        hotness: hot?.hotness ?? lead.score,
        classification: hot?.classification ?? "INSUFFICIENT",
        reactivated: Boolean(hot?.reactivated),
        followUpUrgency: hot?.followUpUrgency ?? 0,
        customer: lead.customer
          ? {
              id: lead.customer.id,
              accountLinked: true,
              name: lead.customer.name,
              email: lead.customer.email,
              phone: lead.customer.phone,
              phoneE164: lead.customer.phoneE164,
              ...displayedCrmClassification(lead),
              createdAt: lead.customer.createdAt.toISOString(),
              emailVerified: Boolean(lead.customer.emailVerified),
              phoneVerification: phoneVerificationTag({
                phone: lead.customer.phone,
                phoneOtpVerifiedAt: lead.customer.phoneOtpVerifiedAt,
                phoneVerifiedAt: lead.customer.phoneVerifiedAt,
                override: lead.customer.phoneVerificationOverride,
                overrideAt: lead.customer.phoneVerificationOverrideAt,
                overrideValue: lead.customer.phoneVerificationOverrideValue,
              }),
              emailVerification: emailLabels.get(lead.id) ?? "Unverified",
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
                createdAt: lead.createdAt.toISOString(),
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
        engagement: lead.customerId
          ? {
              views: hot?.views24h ?? 0,
              saved: engagement.byCustomer.get(lead.customerId)?.searches ?? 0,
              fav: engagement.byCustomer.get(lead.customerId)?.saves ?? 0,
              inq: engagement.byCustomer.get(lead.customerId)?.inquiries ?? 0,
            }
          : { views: hot?.views24h ?? 0, saved: 0, fav: 0, inq: 0 },
        _sortName: (
          lead.customer?.name ||
          lead.customer?.email ||
          lead.prospectName ||
          lead.prospectPhone ||
          lead.source
        ).toLowerCase(),
      };
    });

    if (intelParam === "REACTIVATED") {
      rows = rows.filter((row) => row.reactivated);
    } else if (
      intelParam === "HOT" ||
      intelParam === "WARM" ||
      intelParam === "COLD" ||
      intelParam === "INSUFFICIENT"
    ) {
      rows = rows.filter((row) => row.classification === intelParam);
    }

    const totalCount = rows.length;

    if (needsMemorySort) {
      rows.sort((a, b) => {
        let cmp = 0;
        if (sortKey === "lastLogin") {
          const at = a.lastSeenAt ? new Date(a.lastSeenAt).getTime() : 0;
          const bt = b.lastSeenAt ? new Date(b.lastSeenAt).getTime() : 0;
          cmp = at - bt;
        } else if (sortKey === "name") {
          cmp = a._sortName.localeCompare(b._sortName);
        } else if (sortKey === "status") {
          cmp =
            (PIPELINE_STATUS_ORDER[a.status] ?? 99) -
            (PIPELINE_STATUS_ORDER[b.status] ?? 99);
        } else if (sortKey === "priority") {
          cmp = a.followUpUrgency - b.followUpUrgency;
          if (cmp === 0) cmp = a.hotness - b.hotness;
        }
        if (cmp !== 0) return sortDir === "asc" ? cmp : -cmp;
        return (
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      });
    }

    rows = rows.slice(skip, skip + limit);

    const formattedLeads = rows.map(({ _sortName: _omit, ...lead }) => lead);

    return NextResponse.json({
      ok: true,
      data: {
        leads: formattedLeads,
        pagination: {
          page,
          limit,
          totalCount,
          hasMore: skip + formattedLeads.length < totalCount,
        },
        sort: { key: sortKey, dir: sortDir },
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const access = await authorizeMobileWorkspaceAccess(request);
    const json = await request.json().catch(() => null);
    const agent =
      access.ok
        ? await prisma.user.findUnique({
            where: { id: access.userId },
            select: { email: true, disabledAt: true },
          })
        : null;
    const result = await handleMobileAdvancedLeadCreate({
      access,
      agentEmail: agent?.email ?? null,
      agentDisabled: access.ok && (!agent || agent.disabledAt != null),
      body: json,
      resolveOrganizationId: resolveOrganizationForWorkspaceLeadDesk,
      createLead: createAdvancedManualLead,
      sendWelcome: sendAdvancedLeadWelcomeEmail,
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch {
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message: "Internal server error" },
      { status: 500 },
    );
  }
}
