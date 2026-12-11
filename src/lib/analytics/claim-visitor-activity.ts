import { prisma } from "@/lib/prisma";

/** Same visitor may be claimed once. A different user is refused. */
export function canClaimVisitor(
  currentUserId: string | null | undefined,
  nextUserId: string,
): boolean {
  return !currentUserId || currentUserId === nextUserId;
}

/**
 * Attach anonymous ActivityEvents from one visitor to the user who registered
 * on that same visitor key. Original createdAt is left unchanged.
 * Refuses when the visitor is already linked to a different user.
 * Does not match by IP, email, or across tenants.
 */
export async function claimAnonymousVisitorActivity(input: {
  userId: string;
  visitorId?: string | null;
  visitorKey?: string | null;
}): Promise<{ claimed: number; refused: boolean }> {
  const visitor = input.visitorId
    ? await prisma.siteVisitor.findUnique({
        where: { id: input.visitorId },
        select: { id: true, userId: true },
      })
    : input.visitorKey
      ? await prisma.siteVisitor.findUnique({
          where: { visitorKey: input.visitorKey },
          select: { id: true, userId: true },
        })
      : null;
  if (!visitor) return { claimed: 0, refused: false };
  if (!canClaimVisitor(visitor.userId, input.userId)) {
    return { claimed: 0, refused: true };
  }
  if (!visitor.userId) {
    await prisma.siteVisitor.update({
      where: { id: visitor.id },
      data: { userId: input.userId },
    });
  }
  const updated = await prisma.activityEvent.updateMany({
    where: { visitorId: visitor.id, userId: null },
    data: { userId: input.userId },
  });
  return { claimed: updated.count, refused: false };
}
