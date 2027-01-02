import { prisma } from "@/lib/prisma";

export const TECHNICAL_MFA_VERIFY_WINDOW_MS = 15 * 60_000;
export const TECHNICAL_MFA_VERIFY_MAX_FAILURES = 5;

export async function countRecentTechnicalMfaFailures(
  staffId: string,
  now = Date.now(),
): Promise<number> {
  return prisma.technicalAuditEvent.count({
    where: {
      staffId,
      action: "mfa_verify_failed",
      createdAt: { gte: new Date(now - TECHNICAL_MFA_VERIFY_WINDOW_MS) },
    },
  });
}

export async function technicalMfaVerifyAllowed(
  staffId: string,
  now = Date.now(),
): Promise<boolean> {
  const failures = await countRecentTechnicalMfaFailures(staffId, now);
  return failures < TECHNICAL_MFA_VERIFY_MAX_FAILURES;
}
