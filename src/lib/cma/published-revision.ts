/**
 * A delivered CMA keeps the revision that was shared.
 * Later edits stay on the agent draft until the next delivery.
 * Reports without this field keep their current saved content.
 */

import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { parseSubjectSnapshot, type CmaSubjectSnapshot } from "@/lib/cma/schema";

const publishedRevisionSchema = z.object({
  publishedAt: z.string().datetime(),
  subject: z.unknown(),
  selectedComps: z.unknown(),
  analysis: z.unknown().nullable(),
  recommendedListPrice: z.number().nullable(),
  recommendationNote: z.string().nullable(),
  narrative: z.string().nullable(),
});

type PublishableReport = {
  id: string;
  subjectSnapshot: unknown;
  selectedComps: unknown;
  analysis: unknown;
  recommendedListPrice: number | null;
  recommendationNote: string | null;
  narrative: string | null;
};

export function reportForPublicDelivery<T extends Omit<PublishableReport, "id">>(report: T): T {
  const snapshot = parseSubjectSnapshot(report.subjectSnapshot);
  const published = publishedRevisionSchema.safeParse(snapshot?.publishedRevision);
  if (!published.success) return report;
  const subject = parseSubjectSnapshot(published.data.subject);
  if (!subject) return report;
  const { publishedRevision: _ignored, ...liveSubject } = subject;
  return {
    ...report,
    subjectSnapshot: liveSubject,
    selectedComps: published.data.selectedComps,
    analysis: published.data.analysis,
    recommendedListPrice: published.data.recommendedListPrice,
    recommendationNote: published.data.recommendationNote,
    narrative: published.data.narrative,
  };
}

export function photoReferencedByDelivery(snapshot: CmaSubjectSnapshot | null, photoId: string): boolean {
  const published = publishedRevisionSchema.safeParse(snapshot?.publishedRevision);
  if (!published.success) return false;
  const subject = parseSubjectSnapshot(published.data.subject);
  return subject?.photos?.some((photo) => photo.id === photoId) ?? false;
}

export async function publishDeliveredRevision(report: PublishableReport): Promise<string | null> {
  const snapshot = parseSubjectSnapshot(report.subjectSnapshot);
  if (!snapshot) return null;
  const { publishedRevision: _ignored, ...subject } = snapshot;
  const next: CmaSubjectSnapshot = {
    ...snapshot,
    publishedRevision: {
      publishedAt: new Date().toISOString(),
      subject,
      selectedComps: report.selectedComps,
      analysis: report.analysis ?? null,
      recommendedListPrice: report.recommendedListPrice,
      recommendationNote: report.recommendationNote,
      narrative: report.narrative,
    },
  };
  const updated = await prisma.cmaReport.update({
    where: { id: report.id },
    data: { subjectSnapshot: next as unknown as Prisma.InputJsonValue },
    select: { updatedAt: true },
  });
  return updated.updatedAt.toISOString();
}
