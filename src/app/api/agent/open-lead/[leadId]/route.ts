import { NextResponse } from "next/server";
import { requireAgentUser } from "@/lib/agent";
import { openLeadProfileHref } from "@/lib/agent/lead-profile-query";
import {
  ACTIVE_WORKSPACE_COOKIE,
  activeWorkspaceCookieOptions,
  isTrustedStaffMutationOriginForRequest,
  readActiveWorkspaceIdFromCookies,
  signActiveWorkspaceId,
} from "@/lib/active-workspace";
import { SITE_URL } from "@/lib/constants";
import { isActiveHostnameBoundReadMode } from "@/lib/crm-read-scope";
import { resolveOpenLeadHandoff } from "@/lib/open-lead-handoff";
import { tryTenantStaffContext } from "@/lib/tenancy/tenant-staff-context";
import { resolveTechnicalSupportSession } from "@/lib/technical-support/session";
import { prisma } from "@/lib/prisma";

function deskRedirect(leadId: string) {
  return NextResponse.redirect(
    new URL(openLeadProfileHref(leadId), SITE_URL),
    303,
  );
}

function withWorkspaceCookie(response: NextResponse, workspaceId: string) {
  response.cookies.set(
    ACTIVE_WORKSPACE_COOKIE,
    signActiveWorkspaceId(workspaceId),
    activeWorkspaceCookieOptions(),
  );
  return response;
}

/**
 * Same-workspace / implied-context handoff (cookie write + desk redirect).
 * Rejects true cross-workspace switches — those require POST after confirm UI.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ leadId: string }> },
) {
  const { leadId } = await context.params;
  const support = await resolveTechnicalSupportSession(request);
  if (support) {
    const lead = await prisma.lead.findFirst({
      where: { id: leadId, workspaceId: support.workspaceId },
      select: { id: true },
    });
    if (!lead) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return deskRedirect(lead.id);
  }

  const user = await requireAgentUser();
  if (!user) {
    const signIn = new URL("/pro/sign-in", SITE_URL);
    signIn.searchParams.set(
      "callbackUrl",
      `/agent/open-lead/${encodeURIComponent(leadId)}`,
    );
    return NextResponse.redirect(signIn, 303);
  }

  const cookieWorkspaceId = await readActiveWorkspaceIdFromCookies();
  const handoff = await resolveOpenLeadHandoff({
    userId: user.id,
    leadId,
    cookieWorkspaceId,
  });
  if (!handoff.ok) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (isActiveHostnameBoundReadMode()) {
    const tenant = await tryTenantStaffContext(request, user);
    if (!tenant || tenant.workspaceId !== handoff.workspaceId) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
  }

  if (handoff.needsConfirm) {
    // Do not silently switch — send back to confirmation page.
    return NextResponse.redirect(
      new URL(`/agent/open-lead/${encodeURIComponent(handoff.leadId)}`, SITE_URL),
      303,
    );
  }

  if (handoff.cookieAlreadyCorrect) {
    return deskRedirect(handoff.leadId);
  }

  return withWorkspaceCookie(deskRedirect(handoff.leadId), handoff.workspaceId);
}

/**
 * Stage 3I.1 — confirm cross-workspace lead handoff (POST).
 * Sets signed active-workspace cookie after membership validation.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ leadId: string }> },
) {
  if (!isTrustedStaffMutationOriginForRequest(request)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  if (await resolveTechnicalSupportSession(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const user = await requireAgentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { leadId } = await context.params;
  const cookieWorkspaceId = await readActiveWorkspaceIdFromCookies();
  const handoff = await resolveOpenLeadHandoff({
    userId: user.id,
    leadId,
    cookieWorkspaceId,
  });
  if (!handoff.ok) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (isActiveHostnameBoundReadMode()) {
    const tenant = await tryTenantStaffContext(request, user);
    if (!tenant || tenant.workspaceId !== handoff.workspaceId) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
  }

  return withWorkspaceCookie(deskRedirect(handoff.leadId), handoff.workspaceId);
}
