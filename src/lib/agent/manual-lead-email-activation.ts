/**
 * Category delivery for a manually created lead.
 *
 * User.emailAlertsEnabled stays the global optional-email switch.
 * It defaults to true and is turned off only by an explicit preference
 * change, which also writes a workspace GLOBAL_UNSUBSCRIBE.
 * This module never sets that flag from false back to true, and it never
 * treats a missing category row as an opt-out or as a new opt-out.
 *
 * Saved-search mail is the buyer digest. Neighbourhood sales mail is the
 * seller report, which selects User.isSeller. Turning that flag on matches
 * a self-registered seller and does not create a listing. Mail still needs
 * category authorization: a missing consent record writes an explicit
 * category denial so the global switch alone cannot send.
 * Marketing and SMS are not switched on.
 */

export type ManualLeadEmailCategory = "buyer_digest" | "seller_report" | "marketing";

export type ManualLeadEmailCustomer = {
  /** Current column. New rows default to true, which is not an opt-in event. */
  emailAlertsEnabled: boolean;
  /** Workspace EmailSuppression for this customer or mailbox. */
  emailSuppressed: boolean;
  /** Workspace SMS STOP for this phone. */
  smsSuppressed: boolean;
  /**
   * Explicit CommunicationPreference.enabled values.
   * A missing key means there is no row.
   */
  categoryExplicit?: Partial<Record<ManualLeadEmailCategory, boolean>>;
  isBuyer: boolean;
  isSeller: boolean;
};

export type CategoryDelivery = "allow" | "deny" | "leave";

export type ManualLeadEmailIntent = {
  activateBuyer: boolean;
  activateSeller: boolean;
  buyerPropertyAlertsRequested: boolean;
  sellerWeeklyReportsRequested: boolean;
  /** Complete express or in-date implied consent whose scope includes this mail. */
  buyerEmailConsentComplete: boolean;
  sellerEmailConsentComplete: boolean;
};

export type ManualLeadEmailBlock =
  | "explicitly_disabled"
  | "email_suppressed"
  | "buyer_category_off"
  | "seller_category_off"
  | "buyer_consent_incomplete"
  | "seller_consent_incomplete";

export type ManualLeadEmailActivation = {
  /**
   * leave: do not write the column.
   * keep_false: the column is already false and must stay false.
   */
  emailAlertsEnabledWrite: "leave" | "keep_false";
  /** Value for a saved search created or updated by this manual request. */
  savedSearchEmailAlerts: boolean;
  /** Weekly neighbourhood report is authorized for this workspace. */
  sellerNeighbourhoodEmail: boolean;
  /** Same consumer flag a website seller registration sets. Never clears it. */
  setUserIsBuyer: boolean;
  setUserIsSeller: boolean;
  buyerDigestPreference: CategoryDelivery;
  sellerReportPreference: CategoryDelivery;
  marketingEmail: false;
  sms: false;
  /** Workspace STOP is recorded and is not cleared by this request. */
  smsStopped: boolean;
  blocks: ManualLeadEmailBlock[];
};

function blocked(
  customer: ManualLeadEmailCustomer,
): ManualLeadEmailBlock | null {
  if (customer.emailSuppressed) return "email_suppressed";
  if (customer.emailAlertsEnabled === false) return "explicitly_disabled";
  return null;
}

export function planManualLeadEmailActivation(
  customer: ManualLeadEmailCustomer,
  intent: ManualLeadEmailIntent,
): ManualLeadEmailActivation {
  const globalBlock = blocked(customer);
  const blocks: ManualLeadEmailBlock[] = [];
  if (globalBlock) blocks.push(globalBlock);

  const buyerCategoryOff = customer.categoryExplicit?.buyer_digest === false;
  const sellerCategoryOff = customer.categoryExplicit?.seller_report === false;
  if (buyerCategoryOff) blocks.push("buyer_category_off");
  if (sellerCategoryOff) blocks.push("seller_category_off");

  const buyerConsentOk = intent.buyerEmailConsentComplete;
  const sellerConsentOk = intent.sellerEmailConsentComplete;
  if (intent.buyerPropertyAlertsRequested && !buyerConsentOk) {
    blocks.push("buyer_consent_incomplete");
  }
  if (intent.sellerWeeklyReportsRequested && !sellerConsentOk) {
    blocks.push("seller_consent_incomplete");
  }

  const savedSearchEmailAlerts =
    globalBlock == null &&
    !buyerCategoryOff &&
    intent.buyerPropertyAlertsRequested &&
    buyerConsentOk;

  const sellerNeighbourhoodEmail =
    globalBlock == null &&
    !sellerCategoryOff &&
    intent.sellerWeeklyReportsRequested &&
    sellerConsentOk;

  const buyerDigestPreference: CategoryDelivery = savedSearchEmailAlerts
    ? "allow"
    : intent.activateBuyer
      ? "deny"
      : "leave";
  const sellerReportPreference: CategoryDelivery = sellerNeighbourhoodEmail
    ? "allow"
    : intent.activateSeller
      ? "deny"
      : "leave";

  return {
    emailAlertsEnabledWrite:
      customer.emailAlertsEnabled === false ? "keep_false" : "leave",
    savedSearchEmailAlerts,
    sellerNeighbourhoodEmail,
    setUserIsBuyer:
      (intent.activateBuyer || intent.activateSeller) && !customer.isBuyer,
    setUserIsSeller: intent.activateSeller && !customer.isSeller,
    buyerDigestPreference,
    sellerReportPreference,
    marketingEmail: false,
    sms: false,
    smsStopped: customer.smsSuppressed,
    blocks,
  };
}
