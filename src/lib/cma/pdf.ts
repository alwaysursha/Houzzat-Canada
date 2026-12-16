/**
 * Stage 5.12B — CMA PDF generation from saved CmaReport state.
 *
 * Uses Cloudflare Browser Rendering (binding preferred, REST fallback).
 * No Chromium binary, no Prisma PDF persistence.
 */

import {
  browserRenderingConfigStatus,
  isBrowserRenderingConfigured,
  renderHtmlToPdf,
} from "@/lib/cma/browser-rendering-pdf";
import { sanitizeCmaPdfFilename } from "@/lib/cma/filename";
import {
  buildCmaPresentationDto,
  hasSavedCmaPresentationEvidence,
} from "@/lib/cma/presentation";
import { renderCmaPrintHtml } from "@/lib/cma/print-html";
import { SITE_URL } from "@/lib/constants";
import { cmaPdfCacheKey, readCmaPdfCache, storeCmaPdfCache } from "@/lib/cma/pdf-cache";
import { reportForPublicDelivery } from "@/lib/cma/published-revision";
import { parseSelectedComps, parseSubjectSnapshot } from "@/lib/cma/schema";
import { subjectPhotoKeyMatches } from "@/lib/cma/subject-photo";
import { getChatMediaObject } from "@/lib/chat/voice-notes/storage";
import { attachListingBrokerages } from "@/lib/cma/comp-brokerage";
import { listingPhotoSrc } from "@/lib/listings/photo-src";
import { prisma } from "@/lib/prisma";
import { cmaReportAgentIdentity } from "@/lib/cma/report-identity";
import { resolveWorkspaceBrand } from "@/lib/tenancy/resolve-workspace-brand";
import {
  readAgentReportColor,
  resolveReportColor,
} from "@/lib/cma/report-appearance";

export const CMA_PDF_STATUS = {
  get available() {
    return isBrowserRenderingConfigured();
  },
  get reason() {
    return browserRenderingConfigStatus().reason;
  },
  get mode() {
    return browserRenderingConfigStatus().mode;
  },
};

export type GenerateCmaPdfOk = {
  ok: true;
  bytes: Uint8Array;
  filename: string;
  contentType: "application/pdf";
  via: "binding" | "rest" | "mock" | "cache";
};

export type GenerateCmaPdfErr = {
  ok: false;
  status: number;
  code: string;
  message: string;
  httpStatus?: number;
  cfCode?: number;
};

async function loadSubjectPhotoUrl(
  mls: string | null | undefined,
): Promise<string | null> {
  if (!mls?.trim()) return null;
  try {
    const listing = await prisma.listing.findFirst({
      where: { mlsNumber: mls.trim() },
      select: {
        media: {
          orderBy: { sortOrder: "asc" },
          take: 1,
          select: { url: true },
        },
      },
    });
    const raw = listing?.media[0]?.url ?? null;
    return listingPhotoSrc(raw) ?? raw;
  } catch (err) {
    console.error(
      "[cma-pdf] subject photo lookup failed",
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}

type SavedPrintHtml =
  | {
      ok: true;
      html: string;
      filename: string;
      updatedAtMs: number;
    }
  | GenerateCmaPdfErr;

/**
 * The approved Universal Premium report HTML.
 * Preview, print, and PDF all start from this document.
 */
export async function renderSavedCmaPrintHtml(input: {
  reportId: string;
  workspaceId: string;
}): Promise<SavedPrintHtml> {
  const report = await prisma.cmaReport.findFirst({
    where: {
      id: input.reportId,
      workspaceId: input.workspaceId,
    },
    include: {
      agent: {
        select: {
          name: true,
          email: true,
          phone: true,
          image: true,
          agentProfile: { select: { phone: true, designation: true } },
          pushNotificationPrefs: true,
        },
      },
      lead: {
        select: {
          customer: { select: { name: true } },
        },
      },
    },
  });

  if (!report || !report.workspaceId) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      message: "CMA not found",
    };
  }

  const delivered = reportForPublicDelivery(report);
  if (!hasSavedCmaPresentationEvidence(delivered)) {
    return {
      ok: false,
      status: 422,
      code: "SNAPSHOT_INCOMPLETE",
      message:
        "Saved CMA snapshots are incomplete. Find comps and save before generating PDF.",
    };
  }

  const brand = await resolveWorkspaceBrand(report.workspaceId, {
    scope: "workspace",
  });
  const [workspace, membership] = await Promise.all([
    prisma.workspace.findUnique({
      where: { id: report.workspaceId },
      select: {
        brokerageAffiliation: true,
        professionalIdentity: {
          select: {
            agentDesignation: true,
            agentCellPhone: true,
            brokerageRegisteredName: true,
          },
        },
      },
    }),
    prisma.workspaceMember.findFirst({
      where: {
        workspaceId: report.workspaceId,
        userId: report.agentId,
        status: "ACTIVE",
      },
      select: { workspaceId: true, userId: true, status: true },
    }),
  ]);
  const identity = cmaReportAgentIdentity({
    workspaceId: report.workspaceId,
    userId: report.agentId,
    name: report.agent.name,
    email: report.agent.email,
    userPhone: report.agent.phone,
    userImage: report.agent.image,
    profilePhone: report.agent.agentProfile?.phone ?? null,
    profileDesignation: report.agent.agentProfile?.designation ?? null,
    membership,
    professionalDesignation:
      workspace?.professionalIdentity?.agentDesignation ?? null,
    professionalCellPhone: workspace?.professionalIdentity?.agentCellPhone ?? null,
    brokerageRegisteredName:
      workspace?.professionalIdentity?.brokerageRegisteredName ?? null,
    brokerageAffiliation: workspace?.brokerageAffiliation ?? null,
  });
  const savedComps = parseSelectedComps(delivered.selectedComps);
  const selectedComps = savedComps
    ? {
        ...savedComps,
        items: await attachListingBrokerages(savedComps.items),
      }
    : delivered.selectedComps;
  const inventoryIds = [
    report.subjectMls,
    report.listingMls,
    ...(savedComps?.items.map((item) => item.mlsNumber) ?? []),
  ].filter((value): value is string => Boolean(value?.trim()));
  const inventory = inventoryIds.length
    ? await prisma.listing.findMany({
        where: { mlsNumber: { in: inventoryIds } },
        select: { isMock: true },
      })
    : [];
  const testDocument = inventory.length > 0 && inventory.every((row) => row.isMock);
  const snapshot = parseSubjectSnapshot(delivered.subjectSnapshot);
  const liveSnapshot = parseSubjectSnapshot(report.subjectSnapshot);
  const reportColor = resolveReportColor({
    snapshotColor: snapshot?.reportAppearance?.color,
    agentDefault: readAgentReportColor(report.agent.pushNotificationPrefs),
    workspaceColor: brand.colors.primary,
    delivered: Boolean(liveSnapshot?.publishedRevision),
  });
  const subjectPhotoUrls: string[] = [];
  for (const photo of snapshot?.photos ?? []) {
    if (
      !subjectPhotoKeyMatches({
        objectKey: photo.objectKey,
        workspaceId: report.workspaceId,
        reportId: report.id,
        photoId: photo.id,
      })
    ) {
      continue;
    }
    try {
      const object = await getChatMediaObject({ objectKey: photo.objectKey });
      if (object) {
        subjectPhotoUrls.push(
          `data:image/jpeg;base64,${Buffer.from(object.bytes).toString("base64")}`,
        );
      }
    } catch {
      // Private storage can be unconfigured. The report still renders without this photo.
    }
  }
  const subjectPhotoUrl =
    subjectPhotoUrls[0] ??
    (await loadSubjectPhotoUrl(report.subjectMls ?? report.listingMls));

  const dto = buildCmaPresentationDto({
    report: { ...delivered, selectedComps },
    brand,
    brokerageName: identity.brokerageName,
    testDocument,
    agent: {
      name: identity.name,
      email: identity.email,
      phone: identity.phone,
      designation: identity.designation,
      photoUrl: identity.photoUrl,
    },
    preparedForName:
      parseSubjectSnapshot(report.subjectSnapshot)?.recipientName?.trim() ||
      report.lead?.customer?.name ||
      null,
    subjectPhotoUrl,
    subjectPhotoUrls,
    siteOrigin: SITE_URL,
    reportColor,
  });

  const html = renderCmaPrintHtml(dto);
  const filename = sanitizeCmaPdfFilename({
    addressLine: dto.subject.addressLine,
    preparedDate: report.createdAt,
  });
  return {
    ok: true,
    html,
    filename,
    updatedAtMs: report.updatedAt.getTime(),
  };
}

/**
 * Generate PDF for an authenticated agent CMA (workspace-scoped caller).
 * Uses saved snapshots only — never find-comps / scoring.
 */
export async function generateCmaPdfForReport(input: {
  reportId: string;
  workspaceId: string;
}): Promise<GenerateCmaPdfOk | GenerateCmaPdfErr> {
  if (!isBrowserRenderingConfigured()) {
    return {
      ok: false,
      status: 503,
      code: "PDF_UNAVAILABLE",
      message:
        "PDF generation is not configured. Browser Rendering credentials or binding required.",
    };
  }

  const stamp = await prisma.cmaReport.findFirst({
    where: { id: input.reportId, workspaceId: input.workspaceId },
    select: { updatedAt: true },
  });
  if (!stamp) {
    return {
      ok: false,
      status: 404,
      code: "NOT_FOUND",
      message: "CMA not found",
    };
  }

  const cacheKey = cmaPdfCacheKey(input.reportId, stamp.updatedAt.getTime());
  const cached = readCmaPdfCache(cacheKey);
  if (cached) {
    return {
      ok: true,
      bytes: cached.bytes,
      filename: cached.filename,
      contentType: "application/pdf",
      via: "cache",
    };
  }

  const prepared = await renderSavedCmaPrintHtml(input);
  if (!prepared.ok) return prepared;

  const rendered = await renderHtmlToPdf(prepared.html);
  if (!rendered.ok) {
    return {
      ok: false,
      status: 502,
      code: rendered.code,
      message: rendered.message,
      ...(rendered.httpStatus != null ? { httpStatus: rendered.httpStatus } : {}),
      ...(rendered.cfCode != null ? { cfCode: rendered.cfCode } : {}),
    };
  }

  storeCmaPdfCache(cacheKey, {
    bytes: rendered.bytes,
    filename: prepared.filename,
    contentType: "application/pdf",
  });

  return {
    ok: true,
    bytes: rendered.bytes,
    filename: prepared.filename,
    contentType: "application/pdf",
    via: rendered.via,
  };
}
