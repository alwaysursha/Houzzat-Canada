import { prisma } from "@/lib/prisma";
import {
  presentLeadAcquisition,
  preserveFirstTouch,
  signalsFromCapture,
  type AcquisitionSignals,
  type LeadAcquisitionView,
} from "@/lib/crm/lead-acquisition";

function sessionSignals(session: {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  landingReferrer: string | null;
} | null): AcquisitionSignals | null {
  if (!session) return null;
  return {
    utmSource: session.utmSource,
    utmMedium: session.utmMedium,
    utmCampaign: session.utmCampaign,
    referrer: session.landingReferrer,
  };
}

export async function loadLeadAcquisition(input: {
  customerId: string | null;
  createdAt: Date;
  utmSource: string | null;
  utmMedium?: string | null;
  utmCampaign: string | null;
  listingMls: string | null;
  captureContext: unknown;
}): Promise<LeadAcquisitionView> {
  const capture = signalsFromCapture(input.captureContext);
  const ctx =
    input.captureContext &&
    typeof input.captureContext === "object" &&
    !Array.isArray(input.captureContext)
      ? (input.captureContext as Record<string, unknown>)
      : null;
  const visitorKey =
    typeof ctx?.visitorKey === "string" ? ctx.visitorKey : null;
  const registrationPage =
    typeof ctx?.pathname === "string" && ctx.pathname.trim()
      ? ctx.pathname.trim()
      : null;
  const registrationProperty =
    input.listingMls?.trim() ||
    (typeof ctx?.mlsNumber === "string" ? ctx.mlsNumber.trim() : "") ||
    null;

  const registrationSignals: AcquisitionSignals = {
    utmSource: capture.utmSource ?? input.utmSource,
    utmMedium: capture.utmMedium ?? input.utmMedium ?? null,
    utmCampaign: capture.utmCampaign ?? input.utmCampaign,
    referrer: capture.referrer,
    gclid: capture.gclid,
    gbraid: capture.gbraid,
    wbraid: capture.wbraid,
    msclkid: capture.msclkid,
  };
  const hasRegistrationSignal = Boolean(
    registrationSignals.utmSource ||
      registrationSignals.utmMedium ||
      registrationSignals.utmCampaign ||
      registrationSignals.referrer ||
      registrationSignals.gclid ||
      registrationSignals.gbraid ||
      registrationSignals.wbraid ||
      registrationSignals.msclkid,
  );

  let firstVisit: string | null = null;
  let firstSession: AcquisitionSignals | null = null;
  let latestSession: AcquisitionSignals | null = null;

  if (input.customerId || visitorKey) {
    const visitor = await prisma.siteVisitor.findFirst({
      where: visitorKey ? { visitorKey } : { userId: input.customerId ?? undefined },
      select: { id: true, userId: true, firstSeenAt: true },
    });
    const owned =
      visitor &&
      (!visitor.userId || !input.customerId || visitor.userId === input.customerId);
    if (visitor && owned) {
      firstVisit = visitor.firstSeenAt.toISOString();
      const [earliest, latest] = await Promise.all([
        prisma.siteSession.findFirst({
          where: { visitorId: visitor.id },
          orderBy: { startedAt: "asc" },
          select: {
            utmSource: true,
            utmMedium: true,
            utmCampaign: true,
            landingReferrer: true,
          },
        }),
        prisma.siteSession.findFirst({
          where: { visitorId: visitor.id },
          orderBy: { startedAt: "desc" },
          select: {
            utmSource: true,
            utmMedium: true,
            utmCampaign: true,
            landingReferrer: true,
          },
        }),
      ]);
      firstSession = sessionSignals(earliest);
      latestSession = sessionSignals(latest);
    }
  }

  const recorded = Boolean(firstSession || latestSession || hasRegistrationSignal || firstVisit);
  const originalSignals = preserveFirstTouch(
    firstSession,
    hasRegistrationSignal ? registrationSignals : null,
  );
  return presentLeadAcquisition({
    recorded,
    first: originalSignals,
    latest: latestSession,
    campaignFallback: input.utmCampaign,
    firstVisit,
    registeredAt: input.createdAt.toISOString(),
    registrationPage,
    registrationProperty,
  });
}
