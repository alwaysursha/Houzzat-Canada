/**
 * Latest recorded consent for a workspace user.
 * A missing row leaves signup and seller-claim mail unchanged.
 * Implied consent without a future expiry does not authorize delivery.
 */

import { impliedConsentAllowsDelivery } from "@/lib/agent/agent-customer-account";
import { prisma } from "@/lib/prisma";

export function latestConsentAllowsDelivery(
  latest: { basis: "EXPRESS" | "IMPLIED" | null; expiresAt: Date | null } | null,
  now: Date,
): boolean {
  if (!latest?.basis) return true;
  if (latest.basis === "EXPRESS") return true;
  if (latest.basis === "IMPLIED") {
    return impliedConsentAllowsDelivery({
      basis: "implied",
      expiresAt: latest.expiresAt,
      now,
    });
  }
  const unreachable: never = latest.basis;
  return unreachable;
}

export async function impliedConsentAllowsForUser(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { workspaceId: true },
  });
  if (!user?.workspaceId) return true;
  const latest = await prisma.consentEvent.findFirst({
    where: {
      userId,
      workspaceId: user.workspaceId,
      basis: { not: null },
    },
    orderBy: { createdAt: "desc" },
    select: { basis: true, expiresAt: true },
  });
  return latestConsentAllowsDelivery(latest, new Date());
}
