/**
 * Launchpad opportunity classification and duplicate suppression.
 * Pure helpers — no Prisma.
 */

export const OPPORTUNITY_TAKE = 8;

export type LeadOpportunityKind =
  | "NEW_HIGH_MATCH"
  | "PRICE_REDUCTION"
  | "REACTIVATED_HIGH_INTENT"
  | "REPEAT_INTEREST"
  | "VIEWING_FOLLOW_UP";

export type LeadOpportunity = {
  id: string;
  kind: LeadOpportunityKind;
  leadId: string;
  leadName: string;
  mlsNumber: string | null;
  propertyLabel: string | null;
  reason: string;
  recencyAt: string;
  recommendedAction: string;
  matchScore: number | null;
  intentScore: number | null;
};

export function opportunityDedupeKey(input: {
  kind: LeadOpportunityKind;
  leadId: string;
  mlsNumber?: string | null;
}): string {
  return `${input.kind}:${input.leadId}:${input.mlsNumber?.trim() || ""}`;
}

export function suppressDuplicateOpportunities(
  rows: LeadOpportunity[],
  take = OPPORTUNITY_TAKE,
): LeadOpportunity[] {
  const seen = new Set<string>();
  const out: LeadOpportunity[] = [];
  const ranked = [...rows].sort(
    (a, b) => new Date(b.recencyAt).getTime() - new Date(a.recencyAt).getTime(),
  );
  for (const row of ranked) {
    const key = opportunityDedupeKey(row);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
    if (out.length >= take) break;
  }
  return out;
}

export function opportunityKindLabel(kind: LeadOpportunityKind): string {
  switch (kind) {
    case "NEW_HIGH_MATCH":
      return "New high-match listing";
    case "PRICE_REDUCTION":
      return "Price reduction";
    case "REACTIVATED_HIGH_INTENT":
      return "Reactivated high-intent buyer";
    case "REPEAT_INTEREST":
      return "Repeated property interest";
    case "VIEWING_FOLLOW_UP":
      return "Viewing follow-up";
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}
