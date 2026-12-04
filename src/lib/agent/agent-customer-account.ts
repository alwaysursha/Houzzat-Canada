/**
 * Account capabilities for an agent-added customer.
 * Matches website signup: role stays BUYER, seller intent turns on
 * User.isSeller and User.isBuyer, and activeMode follows that choice.
 * No password, verification, or listing is created here.
 */

export type ConsumerAccountMode = "BUYER" | "SELLER";

export type ConsumerAccountFlags = {
  role: "BUYER";
  isBuyer: boolean;
  isSeller: boolean;
  activeMode: ConsumerAccountMode;
};

export type AgentProfileSelection = {
  activateBuyer: boolean;
  activateSeller: boolean;
};

export function signupAccountFlags(
  intent: "buyer" | "seller",
): ConsumerAccountFlags {
  const asSeller = intent === "seller";
  return {
    role: "BUYER",
    isBuyer: true,
    isSeller: asSeller,
    activeMode: asSeller ? "SELLER" : "BUYER",
  };
}

export function agentAccountFlags(
  selection: AgentProfileSelection,
  existing?: { isBuyer?: boolean; isSeller?: boolean },
): ConsumerAccountFlags {
  const alreadyBuyer = existing?.isBuyer !== false;
  const alreadySeller = existing?.isSeller === true;
  const isSeller = selection.activateSeller || alreadySeller;
  const isBuyer =
    selection.activateBuyer || selection.activateSeller || alreadyBuyer;
  return {
    role: "BUYER",
    isBuyer,
    isSeller,
    activeMode: isSeller ? "SELLER" : "BUYER",
  };
}

export type AgentAccountWrite = {
  setUserIsBuyer: boolean;
  setUserIsSeller: boolean;
  /** leave: do not change an existing customer's current dashboard. */
  activeMode: ConsumerAccountMode | "leave";
  createsListing: false;
  setsPassword: false;
  marksEmailVerified: false;
  marksPhoneVerified: false;
};

export function planAgentAccountWrite(
  selection: AgentProfileSelection,
  existing: { isBuyer: boolean; isSeller: boolean; isNew: boolean },
): AgentAccountWrite {
  const next = agentAccountFlags(selection, existing);
  return {
    setUserIsBuyer: next.isBuyer && !existing.isBuyer,
    setUserIsSeller: next.isSeller && !existing.isSeller,
    activeMode: existing.isNew ? next.activeMode : "leave",
    createsListing: false,
    setsPassword: false,
    marksEmailVerified: false,
    marksPhoneVerified: false,
  };
}

/** Implied consent without a future expiry date does not authorize delivery. */
export function impliedConsentAllowsDelivery(input: {
  basis: "express" | "implied" | null;
  expiresAt: Date | null;
  now: Date;
}): boolean {
  if (input.basis !== "implied") return true;
  if (!input.expiresAt) return false;
  return input.expiresAt.getTime() > input.now.getTime();
}
