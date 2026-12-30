/**
 * Sends the optional advanced-lead welcome email after the lead transaction
 * has committed. A send failure is returned to the caller and does not delete
 * the lead. This module never sends SMS.
 */

import { runAdvancedLeadWelcome, type WelcomeEmailStatus } from "@/lib/agent/advanced-lead-welcome";
import { sealCustomerEmailHref } from "@/lib/auth/email-access";
import {
  isTenantCustomerAccessUrl,
  welcomeAccessPath,
} from "@/lib/auth/email-access-policy";
import { normalizeIdentityEmail } from "@/lib/auth/workspace-identity";
import { lookupEmailSuppression } from "@/lib/communications/suppression";
import { prismaEmailSuppressionStore } from "@/lib/communications/stores";
import { sendAndLogClientEmail } from "@/lib/email/client-send";
import { resolveLeadCustomerEmailChrome } from "@/lib/email/tenant-email-brand";
import { prisma } from "@/lib/prisma";
import { isContactedOrLater } from "@/lib/marketing/policy";
import {
  joinTenantOrigin,
  resolveWorkspaceConsumerOrigin,
} from "@/lib/tenancy/canonical-public-origin";

export async function sendAdvancedLeadWelcomeEmail(input: {
  requested: boolean;
  email: string;
  name: string;
  attestationConfirmed: boolean;
  profiles: { buyer: boolean; seller: boolean };
  workspaceId: string;
  leadId: string;
  customerId: string;
  agentId: string;
  organizationId: string;
}): Promise<WelcomeEmailStatus> {
  if (!input.requested) return "skipped";
  if (!input.email.trim() || !input.customerId.trim()) return "skipped";
  const lead = await prisma.lead.findFirst({
    where: { id: input.leadId, workspaceId: input.workspaceId },
    select: { status: true },
  });
  if (isContactedOrLater(lead?.status)) return "skipped";
  try {
    const [user, suppression, existing, origin, chrome, workspace] =
      await Promise.all([
        prisma.user.findUnique({
          where: { id: input.customerId },
          select: { emailAlertsEnabled: true },
        }),
        lookupEmailSuppression(prismaEmailSuppressionStore(), {
          workspaceId: input.workspaceId,
          email: input.email,
          userId: input.customerId,
        }),
        prisma.leadEmailLog.findFirst({
          where: { leadId: input.leadId, kind: "welcome" },
          select: { id: true },
        }),
        resolveWorkspaceConsumerOrigin(input.workspaceId),
        resolveLeadCustomerEmailChrome({
          workspaceId: input.workspaceId,
          leadId: input.leadId,
          customerId: input.customerId,
        }).catch(() => null),
        prisma.workspace.findUnique({
          where: { id: input.workspaceId },
          select: { name: true },
        }),
      ]);

    const suppressed =
      suppression.status === "suppressed"
        ? true
        : suppression.status === "unavailable"
          ? "unknown"
          : false;
    const businessName =
      chrome?.chrome.brandLabel?.trim() ||
      workspace?.name?.trim() ||
      "your real estate team";
    const destination = joinTenantOrigin(
      origin,
      welcomeAccessPath(input.profiles),
    );
    const sealed = await sealCustomerEmailHref({
      workspaceId: input.workspaceId,
      userId: input.customerId,
      href: destination,
    });
    const accountUrl =
      sealed && isTenantCustomerAccessUrl(sealed)
        ? sealed
        : joinTenantOrigin(origin, "/auth/sign-in");

    return await runAdvancedLeadWelcome(
      {
        requested: input.requested,
        email: input.email,
        name: input.name,
        attestationConfirmed: input.attestationConfirmed,
        profiles: input.profiles,
        suppressed,
        emailAlertsEnabled: user?.emailAlertsEnabled === true,
        alreadySent: existing != null,
        businessName,
        accountUrl,
        chrome: {
          ...chrome?.chrome,
          brandLabel: businessName,
          brandWebsiteUrl: origin,
        },
      },
      async (rendered) => {
        const result = await sendAndLogClientEmail({
          to: normalizeIdentityEmail(input.email),
          rendered,
          stream: "notify",
          customerId: input.customerId,
          leadId: input.leadId,
          sentById: input.agentId,
          organizationId: input.organizationId,
          replyTo: chrome?.replyTo ?? null,
          logToCrm: true,
        });
        return { status: result.status };
      },
    );
  } catch (error) {
    console.error("[advanced-lead-welcome]", error);
    return "failed";
  }
}
