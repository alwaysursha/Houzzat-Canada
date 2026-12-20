/**
 * Listing-specific suggested questions for Quick Property Inquiry.
 * Unknown or unavailable status uses neutral questions.
 * Never derive restricted statuses client-side.
 */

export type InquiryKind =
  | "sale"
  | "lease"
  | "sold"
  | "leased"
  | "conditional"
  | "off-market"
  | "unknown";

const QUESTIONS: Record<InquiryKind, readonly string[]> = {
  sale: [
    "Is it still available?",
    "Any upcoming open houses?",
    "What are the property taxes?",
  ],
  lease: [
    "When is it available?",
    "Is parking included?",
    "What is included in the rent?",
  ],
  sold: [
    "Are similar homes available?",
    "Can you help me find a similar property?",
    "What's my home worth?",
  ],
  leased: [
    "Are similar rentals available?",
    "Can you help me find a rental?",
    "Are there other homes in this area?",
  ],
  conditional: [
    "Are backup offers being considered?",
    "Is the property still available?",
    "Are similar homes available?",
  ],
  "off-market": [
    "Is this home coming back on the market?",
    "Are similar homes available?",
    "Can you tell me more about this area?",
  ],
  unknown: [
    "Can you tell me more about this home?",
    "Are similar homes available?",
    "Can we discuss this property?",
  ],
};

export function quickQuestions(kind: InquiryKind | string): readonly string[] {
  switch (kind) {
    case "sale":
    case "lease":
    case "sold":
    case "leased":
    case "conditional":
    case "off-market":
    case "unknown":
      return QUESTIONS[kind];
    default:
      return QUESTIONS.unknown;
  }
}
