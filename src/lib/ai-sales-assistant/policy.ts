export const AI_SALES_FEATURES = ["summary", "message", "call_prep"] as const;
export type AiSalesFeature = (typeof AI_SALES_FEATURES)[number];

export const AI_SALES_TONES = ["friendly", "professional", "concise"] as const;
export type AiSalesTone = (typeof AI_SALES_TONES)[number];

export const AI_SALES_CHANNELS = ["sms", "email", "chat"] as const;
export type AiSalesChannel = (typeof AI_SALES_CHANNELS)[number];

export const AI_SALES_PURPOSES = [
  "first_contact",
  "follow_up",
  "reactivation",
  "viewing",
  "property_recommendation",
  "seller_follow_up",
] as const;
export type AiSalesPurpose = (typeof AI_SALES_PURPOSES)[number];

export const AI_SALES_DEFAULT_MONTHLY_LIMIT = 400;
export const AI_SALES_MAX_MONTHLY_LIMIT = 5_000;
export const AI_SALES_REGENERATIONS_PER_DAY = 8;

export function isAiSalesFeature(value: unknown): value is AiSalesFeature {
  return (
    typeof value === "string" &&
    (AI_SALES_FEATURES as readonly string[]).includes(value)
  );
}

export function isAiSalesTone(value: unknown): value is AiSalesTone {
  return (
    typeof value === "string" &&
    (AI_SALES_TONES as readonly string[]).includes(value)
  );
}

export function isAiSalesChannel(value: unknown): value is AiSalesChannel {
  return (
    typeof value === "string" &&
    (AI_SALES_CHANNELS as readonly string[]).includes(value)
  );
}

export function isAiSalesPurpose(value: unknown): value is AiSalesPurpose {
  return (
    typeof value === "string" &&
    (AI_SALES_PURPOSES as readonly string[]).includes(value)
  );
}

export function featureEnabled(
  feature: AiSalesFeature,
  flags: {
    summaryEnabled: boolean;
    messagesEnabled: boolean;
    callPrepEnabled: boolean;
  },
): boolean {
  switch (feature) {
    case "summary":
      return flags.summaryEnabled;
    case "message":
      return flags.messagesEnabled;
    case "call_prep":
      return flags.callPrepEnabled;
    default: {
      const _exhaustive: never = feature;
      return _exhaustive;
    }
  }
}
