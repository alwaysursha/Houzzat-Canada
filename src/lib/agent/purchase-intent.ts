/**
 * Purchase-intent scoring. Separate from Phase 1 engagement and follow-up urgency.
 * Confirmed signals are labelled separately from inferred behaviour.
 */

export const PURCHASE_INTENT_HIGH_MIN = 60;
export const PURCHASE_INTENT_WARM_MIN = 30;

export type PurchaseIntentClass = "HIGH" | "WARM" | "LOW" | "INSUFFICIENT";

export type PurchaseIntentReason = {
  key: string;
  label: string;
  points: number;
  origin: "confirmed" | "inferred";
};

export type PurchaseIntentSignals = {
  searchCount: number;
  recentActivity: boolean;
  repeatViews: number;
  savedListings: number;
  viewingRequest: boolean;
  confirmedPreferences: boolean;
  purchaseTimeframe: string | null;
  mortgageFinancing: string | null;
  reactivated: boolean;
  propertySpecificInterest: boolean;
  technicalStaff: boolean;
};

export type PurchaseIntentResult = {
  score: number | null;
  classification: PurchaseIntentClass;
  confirmed: boolean;
  inferred: boolean;
  reasons: PurchaseIntentReason[];
  recommendedAction: string;
};

export const EMPTY_PURCHASE_INTENT_SIGNALS: PurchaseIntentSignals = {
  searchCount: 0,
  recentActivity: false,
  repeatViews: 0,
  savedListings: 0,
  viewingRequest: false,
  confirmedPreferences: false,
  purchaseTimeframe: null,
  mortgageFinancing: null,
  reactivated: false,
  propertySpecificInterest: false,
  technicalStaff: false,
};

function timeframePoints(value: string | null): number {
  switch (value) {
    case "NOW":
      return 18;
    case "ONE_TO_THREE_MONTHS":
      return 14;
    case "THREE_TO_SIX_MONTHS":
      return 8;
    case "SIX_TO_TWELVE_MONTHS":
      return 4;
    case "TWELVE_PLUS_MONTHS":
      return 2;
    case null:
      return 0;
    default:
      return 0;
  }
}

function financingPoints(value: string | null): number {
  switch (value) {
    case "PRE_APPROVED":
    case "CASH":
      return 14;
    case "NOT_PRE_APPROVED":
      return 4;
    case null:
      return 0;
    default:
      return 0;
  }
}

export function scorePurchaseIntent(
  signals: PurchaseIntentSignals,
): PurchaseIntentResult {
  if (signals.technicalStaff) {
    return {
      score: null,
      classification: "INSUFFICIENT",
      confirmed: false,
      inferred: false,
      reasons: [
        {
          key: "technical_staff",
          label: "Technical Staff identities are excluded from purchase-intent scoring",
          points: 0,
          origin: "confirmed",
        },
      ],
      recommendedAction: "No buyer intent is calculated for Technical Staff.",
    };
  }

  const reasons: PurchaseIntentReason[] = [];
  let score = 0;
  let confirmed = false;
  let inferred = false;

  const add = (
    key: string,
    label: string,
    points: number,
    origin: "confirmed" | "inferred",
  ) => {
    if (points <= 0) return;
    score += points;
    reasons.push({ key, label, points, origin });
    if (origin === "confirmed") confirmed = true;
    else inferred = true;
  };

  if (signals.viewingRequest) {
    add("viewing", "Verified viewing request", 18, "confirmed");
  }
  if (signals.confirmedPreferences) {
    add("confirmed_prefs", "Buyer confirmed search preferences", 10, "confirmed");
  }
  const timeframe = timeframePoints(signals.purchaseTimeframe);
  if (timeframe > 0) {
    add(
      "timeframe",
      "Confirmed purchase timeframe is on file",
      timeframe,
      "confirmed",
    );
  }
  const financing = financingPoints(signals.mortgageFinancing);
  if (financing > 0) {
    add(
      "financing",
      "Confirmed financing readiness is on file",
      financing,
      "confirmed",
    );
  }
  if (signals.searchCount >= 3) {
    add("searches", "Repeated property searches", 10, "inferred");
  } else if (signals.searchCount >= 1) {
    add("searches", "Recent property search activity", 5, "inferred");
  }
  if (signals.recentActivity) {
    add("recent", "Recent browsing or CRM activity", 8, "inferred");
  }
  if (signals.repeatViews >= 2) {
    add("repeat_views", "Repeat property views", 10, "inferred");
  }
  if (signals.savedListings >= 1) {
    add(
      "saves",
      signals.savedListings >= 3
        ? "Several saved listings"
        : "Saved listing interest",
      signals.savedListings >= 3 ? 10 : 6,
      "inferred",
    );
  }
  if (signals.reactivated) {
    add("reactivated", "Returned after a quiet period", 10, "inferred");
  }
  if (signals.propertySpecificInterest) {
    add(
      "property_interest",
      "Repeated interest in a specific property",
      8,
      "inferred",
    );
  }

  if (!confirmed && !inferred) {
    return {
      score: null,
      classification: "INSUFFICIENT",
      confirmed: false,
      inferred: false,
      reasons: [
        {
          key: "insufficient",
          label: "Not enough verified buyer activity or confirmed intent",
          points: 0,
          origin: "inferred",
        },
      ],
      recommendedAction: "Collect confirmed preferences or wait for verified activity.",
    };
  }

  const capped = Math.max(0, Math.min(100, Math.round(score)));
  const classification: PurchaseIntentClass =
    capped >= PURCHASE_INTENT_HIGH_MIN
      ? "HIGH"
      : capped >= PURCHASE_INTENT_WARM_MIN
        ? "WARM"
        : "LOW";

  const recommendedAction = signals.viewingRequest
    ? "Plan the requested viewing and confirm availability."
    : classification === "HIGH"
      ? "Share the strongest matching listings and offer a viewing."
      : classification === "WARM"
        ? "Follow up with matching listings that fit confirmed preferences."
        : "Keep the lead warm with one relevant listing when preferences are clear.";

  return {
    score: capped,
    classification,
    confirmed,
    inferred,
    reasons,
    recommendedAction,
  };
}
