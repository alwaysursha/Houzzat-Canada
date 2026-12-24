export const WORKSPACE_MLS_AGREEMENT_FEED_STATUSES = [
  "NOT_CONFIRMED",
  "PENDING",
  "ACTIVE",
  "REVOKED",
] as const;

export type WorkspaceMlsAgreementFeedStatus =
  (typeof WORKSPACE_MLS_AGREEMENT_FEED_STATUSES)[number];

export function parseMlsAgreementFeedStatus(
  value: unknown,
): WorkspaceMlsAgreementFeedStatus | null {
  if (
    value === "NOT_CONFIRMED"
    || value === "PENDING"
    || value === "ACTIVE"
    || value === "REVOKED"
  ) {
    return value;
  }
  return null;
}
