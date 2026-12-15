import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { buildCmaPresentationDto } from "@/lib/cma/presentation";
import { renderCmaPrintHtml } from "@/lib/cma/print-html";
import { reportForPublicDelivery } from "@/lib/cma/published-revision";
import { parseSubjectSnapshot } from "@/lib/cma/schema";
import { decidePublicCmaAccess } from "@/lib/cma/public-cma-access";
import { markAuthorizedCmaView } from "@/lib/cma/issue-invitation";
import { noIndexMetadata } from "@/lib/seo";
import { resolveWorkspaceBrand } from "@/lib/tenancy/resolve-workspace-brand";
import { buildLegacyHouzzatBrand } from "@/lib/tenancy/legacy-houzzat-brand";
import type { CmaAccessDenial } from "@/lib/cma/share-grant";

type Params = { params: Promise<{ token: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return cmaShareMetadata();
}

function cmaShareMetadata(): Metadata {
  return {
    ...noIndexMetadata("Market analysis"),
    description: "Sign in with the invited account to view this report.",
    robots: { index: false, follow: false, nocache: true },
    openGraph: { title: "Market analysis", description: "Sign in to view this report." },
    twitter: { title: "Market analysis", description: "Sign in to view this report." },
  };
}

function denialCopy(reason: CmaAccessDenial, token: string): {
  title: string;
  detail: string;
  href: string | null;
  action: string | null;
} {
  switch (reason) {
    case "UNAUTHENTICATED":
      return {
        title: "Sign in to view this report",
        detail: "Use the account this invitation was sent to. A forwarded link does not open the report.",
        href: `/auth/sign-in?callbackUrl=${encodeURIComponent(`/cma/${token}`)}`,
        action: "Sign in",
      };
    case "EMAIL_UNVERIFIED":
      return {
        title: "Verify your email",
        detail: "This report stays closed until the invited email address is verified. The grace period does not apply.",
        href: "/account",
        action: "Verify email",
      };
    case "VOW_REQUIRED":
      return {
        title: "Accept the current VOW terms",
        detail: "Restricted listing information stays hidden until you accept the current terms yourself.",
        href: "/account",
        action: "Review terms",
      };
    case "STANDALONE":
    case "REVOKED":
    case "EXPIRED":
    case "WRONG_RECIPIENT":
    case "WRONG_TENANT":
    case "INELIGIBLE":
      return {
        title: "This report is unavailable",
        detail: "The invitation is missing, expired, revoked, or it belongs to a different account.",
        href: null,
        action: null,
      };
    default: {
      const _exhaustive: never = reason;
      return _exhaustive;
    }
  }
}

export default async function PublicCmaPage({ params }: Params) {
  const { token } = await params;
  const decision = await decidePublicCmaAccess(token);
  if (!decision?.snapshot) notFound();
  if (decision.denial) {
    const copy = denialCopy(decision.denial, token);
    return (
      <main className="mx-auto max-w-lg px-6 py-16">
        <h1 className="text-2xl text-[#1c1917]">{copy.title}</h1>
        <p className="mt-3 text-sm text-[#1c1917]/70">{copy.detail}</p>
        {copy.href && copy.action ? (
          <Link className="mt-6 inline-block rounded-lg bg-[#1c1917] px-4 py-2 text-sm text-white" href={copy.href}>
            {copy.action}
          </Link>
        ) : null}
      </main>
    );
  }

  const report = decision.report;
  if (report.leadId) {
    await markAuthorizedCmaView({
      reportId: report.id,
      leadId: report.leadId,
      snapshot: decision.snapshot,
      viewerId: decision.snapshot.shareGrant?.recipientUserId ?? report.leadId,
    });
  }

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
    preparedForName:
      decision.snapshot.recipientName?.trim() ||
      report.lead?.customer?.name ||
      null,
    subjectPhotoUrls: (deliveredSnap?.photos ?? []).map(
      (photo) => `/api/cma/${token}/photos/${photo.id}`,
    ),
  });

  const reportHtml = renderCmaPrintHtml(presentation, { fragment: true });
  return <div dangerouslySetInnerHTML={{ __html: reportHtml }} />;
}
