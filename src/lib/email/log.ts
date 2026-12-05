import { redactEmailAccessSecrets } from "@/lib/auth/email-access-policy";
import { SITE_URL } from "@/lib/constants";
import { resolveDefaultOrganizationId } from "@/lib/agent";
import { resolveChildCrmOwnership } from "@/lib/crm-ownership";
import type { RenderedEmail } from "@/lib/email/templates";
import { prisma } from "@/lib/prisma";

/**
 * Persist a client-facing email on the CRM lead timeline (with Preview link).
 * Finds the customer's most relevant lead in the brokerage desk.
 */
export async function logClientEmail(input: {
  customerId?: string | null;
  leadId?: string | null;
  toEmail: string;
  rendered: RenderedEmail;
  sentById?: string | null;
  mlsNumber?: string | null;
  organizationId?: string | null;
  /** Resend message id for open/click webhooks. */
  providerId?: string | null;
}): Promise<{ emailLogId: string; leadId: string } | null> {
  let leadId = input.leadId ?? null;
  let organizationId = input.organizationId ?? null;

  if (!leadId && input.customerId) {
    const lead = await prisma.lead.findFirst({
      where: { customerId: input.customerId },
      orderBy: { updatedAt: "desc" },
      select: { id: true, organizationId: true },
    });
    leadId = lead?.id ?? null;
    organizationId = organizationId ?? lead?.organizationId ?? null;
  }

  if (!leadId) return null;

  if (!organizationId) {
    organizationId = await resolveDefaultOrganizationId();
  }
  if (!organizationId) return null;

  const ownership = await resolveChildCrmOwnership({
    organizationId,
    leadId,
  });

  const row = await prisma.leadEmailLog.create({
    data: {
      organizationId: ownership.organizationId,
      workspaceId: ownership.workspaceId,
      leadId,
      sentById: input.sentById ?? null,
      toEmail: input.toEmail,
      subject: input.rendered.subject,
      body: redactEmailAccessSecrets(input.rendered.text),
      htmlBody: redactEmailAccessSecrets(input.rendered.html),
      kind: input.rendered.kind,
      mlsNumber: input.mlsNumber ?? null,
      providerId: input.providerId ?? null,
    },
    select: { id: true },
  });

  await prisma.leadActivity.create({
    data: {
      leadId,
      userId: input.sentById ?? null,
      type: "email_sent",
      body: input.rendered.subject,
      meta: {
        emailLogId: row.id,
        kind: input.rendered.kind,
        mlsNumber: input.mlsNumber ?? null,
        providerId: input.providerId ?? null,
        previewPath: `/agent/emails/${row.id}`,
      },
    },
  });

  return { emailLogId: row.id, leadId };
}

export function emailPreviewPath(emailLogId: string) {
  return `/agent/emails/${emailLogId}`;
}

export function emailPreviewAbsoluteUrl(emailLogId: string) {
  return `${SITE_URL}${emailPreviewPath(emailLogId)}`;
}

/** Legacy account/watchlist landing. Optional emails now use secure preference tokens. */
export function emailPreferencesUrl() {
  return `${SITE_URL}/account/monitors`;
}
