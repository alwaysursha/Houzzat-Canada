import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { buildCmaPresentationDto } from "@/lib/cma/presentation";
import { renderCmaPrintHtml } from "@/lib/cma/print-html";
import { recordCmaEngagement } from "@/lib/cma/studio-engagement";
import { reportForPublicDelivery } from "@/lib/cma/published-revision";
import { parseSubjectSnapshot } from "@/lib/cma/schema";
import { shareLinkState } from "@/lib/cma/share-access";
import { prisma } from "@/lib/prisma";
import { noIndexMetadata } from "@/lib/seo";
import { resolveWorkspaceBrand } from "@/lib/tenancy/resolve-workspace-brand";
import { buildLegacyHouzzatBrand } from "@/lib/tenancy/legacy-houzzat-brand";

type Params = { params: Promise<{ token: string }> };

export const dynamic = "force-dynamic";

function cmaShareMetadata(title: string, description: string): Metadata {
  return {
    ...noIndexMetadata(title),
    description,
    openGraph: { title, description },
    twitter: { title, description },
  };
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { token } = await params;
  const report = await prisma.cmaReport.findUnique({ where: { token } });
  if (!report) return cmaShareMetadata("CMA", "This report is unavailable.");
  const subjectSnap = parseSubjectSnapshot(report.subjectSnapshot);
  const access = shareLinkState({
    revokedAt: report.revokedAt,
    shareExpiresAt: subjectSnap?.shareExpiresAt,
    now: new Date(),
  });
  if (access !== "open") return cmaShareMetadata("CMA", "This report is unavailable.");
  return cmaShareMetadata(
    `CMA · ${report.subjectAddress ?? report.city}`,
    "Comparable market analysis",
  );
}

export default async function PublicCmaPage({ params }: Params) {
  const { token } = await params;
  const report = await prisma.cmaReport.findUnique({
    where: { token },
    include: {
      agent: {
        select: {
          name: true,
          email: true,
          agentProfile: { select: { phone: true, designation: true } },
        },
      },
      lead: {
        select: {
          customer: { select: { name: true } },
        },
      },
    },
  });
  if (!report) notFound();
  const subjectSnap = parseSubjectSnapshot(report.subjectSnapshot);
  const access = shareLinkState({
    revokedAt: report.revokedAt,
    shareExpiresAt: subjectSnap?.shareExpiresAt,
    now: new Date(),
  });
  if (access !== "open") notFound();

  void recordCmaEngagement({
    action: "CMA_VIEWED",
    reportId: report.id,
    workspaceId: report.workspaceId,
  });

  const brand = report.workspaceId
    ? await resolveWorkspaceBrand(report.workspaceId)
    : buildLegacyHouzzatBrand("legacy-public-cma");

  const delivered = reportForPublicDelivery(report);
  const deliveredSnap = parseSubjectSnapshot(delivered.subjectSnapshot);
  const presentation = buildCmaPresentationDto({
    report: delivered,
    brand,
    agent: {
      name: report.agent.name,
      email: report.agent.email,
      phone: report.agent.agentProfile?.phone ?? null,
      designation: report.agent.agentProfile?.designation ?? null,
    },
    preparedForName: report.lead?.customer?.name ?? null,
    subjectPhotoUrls: (deliveredSnap?.photos ?? []).map(
      (photo) => `/api/cma/${token}/photos/${photo.id}`,
    ),
  });

  const reportHtml = renderCmaPrintHtml(presentation, { fragment: true });

  return <div dangerouslySetInnerHTML={{ __html: reportHtml }} />;
}
