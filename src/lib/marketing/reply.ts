import { prisma } from "@/lib/prisma";
import { recordMarketingHistory } from "@/lib/marketing/history";

export async function pauseMarketingOnCustomerReply(input: {
  workspaceId: string;
  leadId: string;
}) {
  const enrollments = await prisma.marketingEnrollment.findMany({
    where: {
      workspaceId: input.workspaceId,
      leadId: input.leadId,
      status: "ACTIVE",
      campaign: { pauseOnReply: true },
    },
    include: { campaign: { select: { name: true } } },
  });
  for (const enrollment of enrollments) {
    await prisma.marketingDelivery.updateMany({
      where: {
        enrollmentId: enrollment.id,
        status: { in: ["PENDING", "FAILED"] },
      },
      data: { status: "SKIPPED", skipReason: "customer_reply" },
    });
    await prisma.marketingEnrollment.update({
      where: { id: enrollment.id },
      data: {
        status: "PAUSED",
        pausedAt: new Date(),
        nextRunAt: null,
      },
    });
    await recordMarketingHistory({
      workspaceId: input.workspaceId,
      campaignId: enrollment.campaignId,
      enrollmentId: enrollment.id,
      leadId: input.leadId,
      kind: "campaign_paused",
      summary: `Paused ${enrollment.campaign.name} after a customer reply`,
    });
  }
  return enrollments.length;
}
