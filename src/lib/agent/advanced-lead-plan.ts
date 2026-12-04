/**
 * What an agent-added customer receives.
 * Account flags match website signup. Mail still needs category consent.
 * An attestation checkbox is not customer consent and never sets caslConsentAt.
 */

import {
  agentAccountFlags,
  impliedConsentAllowsDelivery,
  planAgentAccountWrite,
  type AgentAccountWrite,
} from "@/lib/agent/agent-customer-account";
import {
  planManualLeadEmailActivation,
  type CategoryDelivery,
  type ManualLeadEmailActivation,
} from "@/lib/agent/manual-lead-email-activation";
import { advancedLeadEmailActivationEnabled } from "@/lib/agent/advanced-lead-flag";
import { finalizeWritableLeadClassification } from "@/lib/agent/lead-classification";
import {
  buyerCriteriaPresent,
  selectedProfiles,
  type AdvancedLeadRequest,
} from "@/lib/agent/advanced-lead-request";
import type { LeadIntent } from "@prisma/client";

export const AGENT_CATEGORY_ALLOW_SOURCE = "agent_recorded_category_allow";
export const AGENT_CATEGORY_DENY_SOURCE = "agent_recorded_category_deny";

export type RecordedConsent = AdvancedLeadRequest["consent"];

export type ConsentCategory = "buyer_digest" | "seller_report";

const IMPLIED_RELATIONSHIP = {
  existing_business: "EXISTING_BUSINESS",
  existing_non_business: "EXISTING_NON_BUSINESS",
  inquiry: "INQUIRY",
  business_card: "BUSINESS_CARD",
} as const;

const EXPRESS_METHOD = {
  verbal: "VERBAL",
  written: "WRITTEN",
  electronic: "ELECTRONIC",
} as const;

export type CustomerMailSnapshot = {
  isNew: boolean;
  isBuyer: boolean;
  isSeller: boolean;
  emailAlertsEnabled: boolean;
  emailSuppressed: boolean;
  smsSuppressed: boolean;
  caslConsentAt: Date | null;
  categoryExplicit?: { buyer_digest?: boolean; seller_report?: boolean };
};

export type AdvancedLeadPlan = {
  lead: { isBuyer: boolean; isSeller: boolean; intent: LeadIntent };
  account: AgentAccountWrite;
  flags: ReturnType<typeof agentAccountFlags>;
  email: ManualLeadEmailActivation;
  buyerDigestWrite: CategoryDelivery;
  sellerReportWrite: CategoryDelivery;
  writeConsentEvent: boolean;
  /** Express mail consent only. Implied consent never sets this. */
  setCaslConsentAt: boolean;
  savedSearch: boolean;
  sellerAddress: string | null;
};

function parseDay(value: string | undefined, endOfDay: boolean): Date | null {
  if (!value) return null;
  const iso = value.length === 10
    ? `${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`
    : value;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

function scopeIncludes(
  consent: RecordedConsent,
  category: ConsentCategory,
): boolean {
  return Boolean(consent?.scope?.includes(category));
}

function emailChannel(consent: RecordedConsent): boolean {
  return Boolean(consent?.authorizedChannels?.includes("email"));
}

export function categoryConsentComplete(
  consent: RecordedConsent,
  category: ConsentCategory,
  now: Date,
): boolean {
  if (!consent || !emailChannel(consent) || !scopeIncludes(consent, category)) {
    return false;
  }
  if (consent.basis === "express") {
    return Boolean(
      consent.method &&
        consent.disclosuresConfirmed === true &&
        consent.expressObtainedBy &&
        parseDay(consent.obtainedAt, false),
    );
  }
  if (consent.basis === "implied") {
    const expiresAt = parseDay(consent.expiresAt, true);
    return Boolean(
      consent.impliedRelationship &&
        parseDay(consent.effectiveFrom, false) &&
        impliedConsentAllowsDelivery({
          basis: "implied",
          expiresAt,
          now,
        }),
    );
  }
  const unreachable: never = consent.basis;
  return unreachable;
}

export function consentEventColumns(
  consent: NonNullable<RecordedConsent>,
): {
  basis: "EXPRESS" | "IMPLIED";
  method: "VERBAL" | "WRITTEN" | "ELECTRONIC" | null;
  obtainedAt: Date | null;
  impliedRelationship:
    | "EXISTING_BUSINESS"
    | "EXISTING_NON_BUSINESS"
    | "INQUIRY"
    | "BUSINESS_CARD"
    | null;
  effectiveFrom: Date | null;
  expiresAt: Date | null;
  expressObtainedBy: string | null;
  disclosuresConfirmed: boolean | null;
} {
  if (consent.basis === "express") {
    return {
      basis: "EXPRESS",
      method: consent.method ? EXPRESS_METHOD[consent.method] : null,
      obtainedAt: parseDay(consent.obtainedAt, false),
      impliedRelationship: null,
      effectiveFrom: null,
      expiresAt: null,
      expressObtainedBy: consent.expressObtainedBy?.trim() || null,
      disclosuresConfirmed: consent.disclosuresConfirmed === true,
    };
  }
  if (consent.basis === "implied") {
    return {
      basis: "IMPLIED",
      method: null,
      obtainedAt: parseDay(consent.obtainedAt, false),
      impliedRelationship: consent.impliedRelationship
        ? IMPLIED_RELATIONSHIP[consent.impliedRelationship]
        : null,
      effectiveFrom: parseDay(consent.effectiveFrom, false),
      expiresAt: parseDay(consent.expiresAt, true),
      expressObtainedBy: null,
      disclosuresConfirmed: null,
    };
  }
  const unreachable: never = consent.basis;
  return unreachable;
}

/**
 * A new account, or a flag this request turns on, needs an explicit category
 * row when consent is missing. An existing profile is left on its current
 * fail-open or recorded preference.
 */
export function categoryDeliveryForActivation(input: {
  planned: CategoryDelivery;
  turningOn: boolean;
  isNew: boolean;
}): CategoryDelivery {
  if (input.planned === "allow") return "allow";
  if (input.planned === "deny" && (input.isNew || input.turningOn)) {
    return "deny";
  }
  return "leave";
}

/** Never revive an opt-out, and never replace an existing allow with a deny. */
export function applyCategoryDelivery(
  existing: boolean | null,
  delivery: CategoryDelivery,
): "allow" | "deny" | "skip" {
  if (delivery === "leave") return "skip";
  if (existing === false) return "skip";
  if (existing === true && delivery === "deny") return "skip";
  return delivery;
}

export function planAdvancedLead(
  request: AdvancedLeadRequest,
  customer: CustomerMailSnapshot,
  now: Date,
): AdvancedLeadPlan {
  const profiles = selectedProfiles(request);
  const selection = {
    activateBuyer: profiles.buyer,
    activateSeller: profiles.seller,
  };
  const flags = agentAccountFlags(
    selection,
    customer.isNew
      ? undefined
      : { isBuyer: customer.isBuyer, isSeller: customer.isSeller },
  );
  const account = planAgentAccountWrite(selection, {
    isBuyer: customer.isNew ? false : customer.isBuyer,
    isSeller: customer.isNew ? false : customer.isSeller,
    isNew: customer.isNew,
  });
  const buyerEmailConsentComplete = categoryConsentComplete(
    request.consent,
    "buyer_digest",
    now,
  );
  const sellerEmailConsentComplete = categoryConsentComplete(
    request.consent,
    "seller_report",
    now,
  );
  const email = planManualLeadEmailActivation(
    {
      emailAlertsEnabled: customer.emailAlertsEnabled,
      emailSuppressed: customer.emailSuppressed,
      smsSuppressed: customer.smsSuppressed,
      categoryExplicit: customer.categoryExplicit,
      isBuyer: customer.isNew ? false : customer.isBuyer,
      isSeller: customer.isNew ? false : customer.isSeller,
    },
    {
      activateBuyer: profiles.buyer || profiles.seller,
      activateSeller: profiles.seller,
      buyerPropertyAlertsRequested: request.buyerSearch?.alerts === true,
      sellerWeeklyReportsRequested:
        request.sellerProperty?.weeklyReports === true,
      buyerEmailConsentComplete,
      sellerEmailConsentComplete,
    },
  );
  const expressMail =
    request.consent?.basis === "express" &&
    (buyerEmailConsentComplete || sellerEmailConsentComplete);
  const blocked =
    customer.emailSuppressed || customer.emailAlertsEnabled === false;
  const emailActivation = advancedLeadEmailActivationEnabled();
  const buyerDelivery = categoryDeliveryForActivation({
    planned: emailActivation ? email.buyerDigestPreference : "deny",
    turningOn: account.setUserIsBuyer,
    isNew: customer.isNew,
  });
  const sellerDelivery = categoryDeliveryForActivation({
    planned: emailActivation ? email.sellerReportPreference : "deny",
    turningOn: account.setUserIsSeller,
    isNew: customer.isNew,
  });
  return {
    lead: finalizeWritableLeadClassification({
      isBuyer: profiles.buyer,
      isSeller: profiles.seller,
    }),
    account,
    flags,
    email,
    buyerDigestWrite: buyerDelivery,
    sellerReportWrite: sellerDelivery,
    writeConsentEvent: buyerEmailConsentComplete || sellerEmailConsentComplete,
    setCaslConsentAt:
      emailActivation &&
      expressMail &&
      !blocked &&
      customer.caslConsentAt == null,
    savedSearch: buyerCriteriaPresent(request.buyerSearch),
    sellerAddress: request.sellerProperty?.address.trim() || null,
  };
}
