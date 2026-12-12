/**
 * V2 shell loader: one lead findUnique after auth, plus assignable agents
 * only when the Assign control is shown (platform admin).
 */
import type { AgentOrgContext } from "@/lib/agent";
import { listAssignableCrmAgents } from "@/lib/agent/assignable-agents";
import { displayedCrmClassification } from "@/lib/agent/lead-classification";
import { v2CanAccessLead } from "@/lib/agent/lead-profile-v2/access";
import type { LeadProfileV2Shell } from "@/lib/agent/lead-profile-v2/types";
import { loadLeadAcquisition } from "@/lib/crm/load-lead-acquisition";
import { phoneVerificationTag } from "@/lib/crm/contact-verification";
import {
  prospectEmailLabel,
  prospectHasContact,
  prospectPhoneLabel,
} from "@/lib/agent/lead-prospect";
import { resolveEmailVerificationLabel } from "@/lib/crm/resolve-email-verification";
import { prisma } from "@/lib/prisma";

export const LEAD_PROFILE_V2_SHELL_SELECT = {
  id: true,
  status: true,
  source: true,
  score: true,
  notes: true,
  listingMls: true,
  inquiryTag: true,
  assignedAgentId: true,
  organizationId: true,
  workspaceId: true,
  createdAt: true,
  updatedAt: true,
  statusChangedAt: true,
  firstRespondedAt: true,
  contactConsentAt: true,
  lostReason: true,
  winReason: true,
  utmSource: true,
  utmMedium: true,
  utmCampaign: true,
  utmContent: true,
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
  isBuyer: true,
  isSeller: true,
  intent: true,
  customer: {
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      phoneE164: true,
      purchaseTimeframe: true,
      ownsHome: true,
      mortgageFinancing: true,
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
      createdAt: true,
      caslConsentAt: true,
      termsAcceptedAt: true,
      vowAcceptedAt: true,
      homeAddress: true,
      homeUnit: true,
      emailUpdateRequestedAt: true,
      phoneUpdateRequestedAt: true,
    },
  },
  assignedAgent: {
    select: { id: true, name: true, email: true },
  },
  adCampaign: { select: { id: true, name: true } },
} as const;

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export async function loadLeadProfileV2Shell(
  ctx: AgentOrgContext,
  leadId: string,
): Promise<LeadProfileV2Shell | null> {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: LEAD_PROFILE_V2_SHELL_SELECT,
  });
  if (!lead || !v2CanAccessLead(ctx, lead)) return null;

  const canAssignLeads = ctx.isPlatformAdmin;
  const teamMembers = canAssignLeads
    ? await listAssignableCrmAgents(ctx)
    : [];

  const lastTouch = lead.firstRespondedAt || lead.updatedAt;
  const consented = Boolean(
    lead.contactConsentAt || lead.customer?.caslConsentAt,
  );
  const [acquisition, emailVerificationLabel] = await Promise.all([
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

  return {
    lead: {
      id: lead.id,
      status: lead.status,
      source: lead.source,
      score: lead.score,
      notes: lead.notes,
      listingMls: lead.listingMls,
      inquiryTag: lead.inquiryTag,
      assignedAgentId: lead.assignedAgentId,
      createdAt: lead.createdAt.toISOString(),
      statusChangedAt: (lead.statusChangedAt ?? lead.createdAt).toISOString(),
      firstRespondedAt: iso(lead.firstRespondedAt),
      contactConsentAt: iso(lead.contactConsentAt),
      lostReason: lead.lostReason,
      winReason: lead.winReason,
      utmSource: lead.utmSource,
      utmCampaign: lead.utmCampaign,
      utmContent: lead.utmContent,
      captureContext: lead.captureContext ?? null,
      acquisition,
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
            ownsHome: lead.customer.ownsHome,
            mortgageFinancing: lead.customer.mortgageFinancing,
            emailVerified: iso(lead.customer.emailVerified),
            emailSystemVerifiedAt: iso(lead.customer.emailSystemVerifiedAt),
            emailVerificationMethod: lead.customer.emailVerificationMethod,
            phoneVerified: Boolean(lead.customer.phoneVerifiedAt),
            phoneOtpVerified: Boolean(lead.customer.phoneOtpVerifiedAt),
            createdAt: lead.customer.createdAt.toISOString(),
            caslConsentAt: iso(lead.customer.caslConsentAt),
            termsAcceptedAt: iso(lead.customer.termsAcceptedAt),
            vowAcceptedAt: iso(lead.customer.vowAcceptedAt),
            homeAddress: lead.customer.homeAddress,
            homeUnit: lead.customer.homeUnit,
            emailUpdateRequestedAt: iso(lead.customer.emailUpdateRequestedAt),
            phoneUpdateRequestedAt: iso(lead.customer.phoneUpdateRequestedAt),
            ...(emailVerificationLabel
              ? { emailVerificationLabel }
              : {}),
            phoneVerificationLabel: phoneVerificationTag({
              phone: lead.customer.phone,
              phoneOtpVerifiedAt: lead.customer.phoneOtpVerifiedAt,
              phoneVerifiedAt: lead.customer.phoneVerifiedAt,
              override: lead.customer.phoneVerificationOverride,
              overrideAt: lead.customer.phoneVerificationOverrideAt,
              overrideValue: lead.customer.phoneVerificationOverrideValue,
            }),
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
              purchaseTimeframe: null,
              ownsHome: null,
              mortgageFinancing: null,
              emailVerified: null,
              emailSystemVerifiedAt: null,
              emailVerificationMethod: null,
              phoneVerified: false,
              phoneOtpVerified: false,
              createdAt: lead.createdAt.toISOString(),
              caslConsentAt: null,
              termsAcceptedAt: null,
              vowAcceptedAt: null,
              homeAddress: lead.prospectHomeAddress,
              homeUnit: null,
              emailUpdateRequestedAt: null,
              phoneUpdateRequestedAt: null,
              ...(prospectEmailLabel(lead)
                ? { emailVerificationLabel: prospectEmailLabel(lead) }
                : {}),
              ...(prospectPhoneLabel(lead)
                ? { phoneVerificationLabel: prospectPhoneLabel(lead) }
                : {}),
            }
          : null,
      assignedAgent: lead.assignedAgent,
      adCampaign: lead.adCampaign,
    },
    permissions: {
      canSeeTeamLeads: ctx.canSeeTeamLeads,
      canAssignLeads,
      canClaim: !lead.assignedAgentId,
      consented,
    },
    teamMembers,
    lastTouchAt: lastTouch.toISOString(),
  };
}
