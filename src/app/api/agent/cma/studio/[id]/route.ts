/**
 * Workspace CMA Studio report: reload, comparable search, and saved edits.
 * Does not accept a client-supplied workspace id.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { requireAgentContextForRequest } from "@/lib/agent";
import {
  assertLeadInWorkspace,
  canAccessCmaInWorkspace,
  findWorkspaceCma,
} from "@/lib/cma/access";
import {
  analyzeSelectedComps,
  findAdvancedComps,
  findAdvancedCompsFromSubject,
} from "@/lib/cma/engine";
import {
  CMA_JSON_VERSION,
  cmaSelectedCompSchema,
  cmaStudioSessionSchema,
  parseCmaAnalysis,
  parseSelectedComps,
  parseSubjectSnapshot,
} from "@/lib/cma/schema";
import { valuateSoldComparables } from "@/lib/cma/valuation";
import { prisma } from "@/lib/prisma";
import { recordCmaCreated, recordCmaTimeline } from "@/lib/cma/issue-invitation";
import { applyAgentSnapshotEdit, readShareGrant, subjectForAgent } from "@/lib/cma/share-grant";
import { attachListingBrokerages } from "@/lib/cma/comp-brokerage";
import { resolveWorkspaceBrand } from "@/lib/tenancy/resolve-workspace-brand";
import { validateOptionalBrandColor } from "@/lib/tenancy/brand-colors";
import { resolveThemePalette } from "@/lib/tenancy/templates";
import {
  CMA_REPORT_COLORS,
  normalizeReportHex,
  readAgentReportColor,
  resolveReportColor,
  workspaceColorIsNeutralFallback,
  writeAgentReportColor,
} from "@/lib/cma/report-appearance";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const criteriaSchema = z.object({
  expectedUpdatedAt: z.string().datetime(),
  radiusKm: z.number().min(0.5).max(12).default(1.5),
  soldAgeDays: z.number().int().min(30).max(365).default(90),
  expand: z.boolean().default(true),
  soldLimit: z.number().int().min(1).max(15).optional(),
  competitionLimit: z.number().int().min(0).max(12).optional(),
  boundary: z
    .discriminatedUnion("mode", [
      z.object({ mode: z.literal("radius") }),
      z.object({
        mode: z.literal("polygon"),
        ring: z.array(z.object({ lat: z.number(), lng: z.number() })).min(3).max(40),
      }),
    ])
    .optional(),
});

const patchSchema = z.object({
  expectedUpdatedAt: z.string().datetime(),
  leadId: z.string().trim().min(1).max(128).nullable().optional(),
  selectedComps: z.array(cmaSelectedCompSchema).optional(),
  recommendedListPrice: z.number().int().positive().nullable().optional(),
  recommendationNote: z.string().max(4000).nullable().optional(),
  narrative: z.string().max(8000).nullable().optional(),
  studioSession: cmaStudioSessionSchema.optional(),
  recipientName: z.string().trim().max(120).nullable().optional(),
  appearance: z
    .object({
      color: z.string().trim().max(7).optional(),
      saveAsDefault: z.boolean().optional(),
      resetToWorkspace: z.boolean().optional(),
    })
    .optional(),
  revoke: z.literal(true).optional(),
  restoreShare: z.literal(true).optional(),
}).refine((value) => !(value.revoke && value.restoreShare), {
  message: "Choose revoke or restore",
});

async function loadOwned(request: Request, id: string) {
  const agent = await requireAgentContextForRequest(request);
  if (!agent?.workspaceId || !agent.workspaceRole) return { error: "Unauthorized" as const, status: 401 };
  const report = await findWorkspaceCma({ id, workspaceId: agent.workspaceId });
  if (
    !report ||
    !canAccessCmaInWorkspace({
      role: agent.workspaceRole,
      cmaAgentId: report.agentId,
      userId: agent.user.id,
    })
  ) {
    return { error: "CMA not found" as const, status: 404 };
  }
  return { agent, report };
}

function revisionConflict(updatedAt: Date, expected: string): boolean {
  const parsed = Date.parse(expected);
  return !Number.isFinite(parsed) || parsed !== updatedAt.getTime();
}

function analysisForClients(report: {
  analysis: unknown;
  selectedComps: unknown;
}): unknown {
  const analysis = parseCmaAnalysis(report.analysis);
  if (!analysis || analysis.actualMedianSoldPrice !== undefined) {
    return report.analysis;
  }
  const sold =
    parseSelectedComps(report.selectedComps)?.items.filter(
      (item) => item.role === "SOLD",
    ) ?? [];
  const live = valuateSoldComparables(sold);
  return {
    ...analysis,
    medianSoldPrice: live.actualMedian,
    medianPricePerSqft: live.medianPricePerSqft,
    observedSoldLow: live.actualLow,
    observedSoldHigh: live.actualHigh,
    adjustedMedianPrice: live.adjustedMedian,
    adjustedObservedLow: live.adjustedLow,
    adjustedObservedHigh: live.adjustedHigh,
  };
}

export async function GET(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await loadOwned(request, id);
  if ("error" in loaded) {
    return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  }
  const report = loaded.report;
  const brand = await resolveWorkspaceBrand(loaded.agent.workspaceId!, {
    scope: "workspace",
  });
  const [brandingRow, agentUser] = await Promise.all([
    prisma.workspaceBranding.findUnique({
      where: { workspaceId: loaded.agent.workspaceId! },
      select: { primaryColor: true, themeId: true },
    }),
    prisma.user.findUnique({
      where: { id: loaded.agent.user.id },
      select: { pushNotificationPrefs: true },
    }),
  ]);
  const explicitPrimary = validateOptionalBrandColor(brandingRow?.primaryColor);
  const neutralFallback = workspaceColorIsNeutralFallback({
    explicitPrimary: explicitPrimary.ok ? explicitPrimary.value : null,
    themeApplied: Boolean(resolveThemePalette(brandingRow?.themeId)),
  });
  const snapshot = parseSubjectSnapshot(report.subjectSnapshot);
  const agentDefault = readAgentReportColor(agentUser?.pushNotificationPrefs);
  const reportColor = resolveReportColor({
    snapshotColor: snapshot?.reportAppearance?.color,
    agentDefault,
    workspaceColor: brand.colors.primary,
    delivered: Boolean(snapshot?.publishedRevision),
  });
  const selected = parseSelectedComps(report.selectedComps);
  return NextResponse.json({
    brand: {
      displayName: brand.displayName,
      logoUrl: brand.logoUrl,
      primaryColor: brand.colors.primary,
      secondaryColor: brand.colors.secondary,
    },
    appearance: {
      workspaceColor: normalizeReportHex(brand.colors.primary) ?? "#1c1917",
      neutralFallback,
      reportColor,
      agentDefault,
      colors: CMA_REPORT_COLORS,
    },
    id: report.id,
    token: report.token,
    updatedAt: report.updatedAt.toISOString(),
    subjectAddress: report.subjectAddress,
    city: report.city,
    subjectMls: report.subjectMls,
    leadId: report.leadId,
    summary: report.summary,
    revoked: Boolean(report.revokedAt),
    recommendedListPrice: report.recommendedListPrice,
    recommendationNote: report.recommendationNote,
    narrative: report.narrative,
    subject: subjectForAgent(parseSubjectSnapshot(report.subjectSnapshot)),
    recipientName: parseSubjectSnapshot(report.subjectSnapshot)?.recipientName ?? null,
    invitationExpiresAt: readShareGrant(parseSubjectSnapshot(report.subjectSnapshot))?.expiresAt ?? null,
    selectedComps: selected
      ? { ...selected, items: await attachListingBrokerages(selected.items) }
      : null,
    analysis: analysisForClients(report),
  });
}

export async function POST(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await loadOwned(request, id);
  if ("error" in loaded) {
    return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  }
  const parsed = criteriaSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid search criteria" }, { status: 400 });
  }
  if (revisionConflict(loaded.report.updatedAt, parsed.data.expectedUpdatedAt)) {
    return NextResponse.json({ error: "Report revision changed." }, { status: 409 });
  }
  const snapshot = parseSubjectSnapshot(loaded.report.subjectSnapshot);
  const subjectMls = loaded.report.subjectMls ?? loaded.report.listingMls;
  const existing = parseSelectedComps(loaded.report.selectedComps);
  const agentKept = existing?.items.filter((comp) => comp.source === "AGENT") ?? [];
  const agentIds = agentKept.map((comp) => comp.mlsNumber);
  const criteria = {
    radiusKm: parsed.data.radiusKm,
    soldAgeDays: parsed.data.soldAgeDays,
    expand: parsed.data.expand,
    soldLimit: parsed.data.soldLimit,
    competitionLimit: parsed.data.competitionLimit,
    boundary: parsed.data.boundary,
  };
  const found = snapshot
    ? await findAdvancedCompsFromSubject({
        subject: snapshot,
        criteria,
        excludeMls: [...(subjectMls ? [subjectMls] : []), ...agentIds],
        workspaceId: loaded.agent.workspaceId!,
      })
    : subjectMls
      ? await findAdvancedComps({ subjectMls, workspaceId: loaded.agent.workspaceId! })
      : { error: "Subject property could not be resolved" };
  if ("error" in found) {
    return NextResponse.json({ error: found.error }, { status: 404 });
  }
  const merged = [
    ...found.selectedComps.filter((comp) => !agentIds.includes(comp.mlsNumber)),
    ...agentKept,
  ];
  const analysis = {
    ...analyzeSelectedComps(merged, found.analysis.widenStage),
    expansionNote: found.expansionNote,
  };
  const updated = await prisma.cmaReport.update({
    where: { id: loaded.report.id },
    data: {
      summary: `${found.summary} ${found.expansionNote}`,
      selectedComps: {
        version: CMA_JSON_VERSION,
        items: merged,
      } as unknown as Prisma.InputJsonValue,
      analysis: analysis as unknown as Prisma.InputJsonValue,
      comps: merged.map((comp) => ({
        mlsNumber: comp.mlsNumber,
        addressLine: comp.property.addressLine,
        status: comp.property.status,
        listPrice: comp.property.listPrice,
        soldPrice: comp.property.soldPrice,
        beds: comp.property.beds,
        baths: comp.property.baths,
        sqft: comp.property.sqft,
        distanceKm: comp.distanceKm,
      })) as Prisma.InputJsonValue,
    },
  });
  return NextResponse.json({
    updatedAt: updated.updatedAt.toISOString(),
    expansionNote: found.expansionNote,
    selectedComps: merged,
    alternates: found.alternates.filter((comp) => !agentIds.includes(comp.mlsNumber)),
    analysis,
  });
}

export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await loadOwned(request, id);
  if ("error" in loaded) {
    return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  }
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid CMA update" }, { status: 400 });
  }
  if (revisionConflict(loaded.report.updatedAt, parsed.data.expectedUpdatedAt)) {
    return NextResponse.json({ error: "Report revision changed." }, { status: 409 });
  }
  if (parsed.data.leadId) {
    const leadOk = await assertLeadInWorkspace({
      leadId: parsed.data.leadId,
      workspaceId: loaded.agent.workspaceId!,
      userId: loaded.agent.user.id,
      role: loaded.agent.workspaceRole!,
    });
    if (!leadOk.ok) {
      return NextResponse.json({ error: leadOk.message }, { status: leadOk.status });
    }
  }
  const items = parsed.data.selectedComps;
  const previousAnalysis = parseCmaAnalysis(loaded.report.analysis);
  const analysis = items
    ? {
        ...analyzeSelectedComps(items, previousAnalysis?.widenStage ?? 1),
        ...(previousAnalysis?.expansionNote
          ? { expansionNote: previousAnalysis.expansionNote }
          : {}),
      }
    : undefined;
  const leadChanged =
    parsed.data.leadId !== undefined && parsed.data.leadId !== loaded.report.leadId;
  let nextSnapshot: Prisma.InputJsonValue | undefined;
  let savedDefault: string | null | undefined;
  if (
    parsed.data.studioSession ||
    parsed.data.recipientName !== undefined ||
    parsed.data.appearance ||
    leadChanged
  ) {
    const snapshot = parseSubjectSnapshot(loaded.report.subjectSnapshot);
    if (!snapshot) {
      return NextResponse.json({ error: "CMA not found" }, { status: 404 });
    }
    let reportAppearance = snapshot.reportAppearance;
    if (parsed.data.appearance) {
      const brand = await resolveWorkspaceBrand(loaded.agent.workspaceId!, {
        scope: "workspace",
      });
      const workspaceColor = normalizeReportHex(brand.colors.primary) ?? "#1c1917";
      const chosen = parsed.data.appearance.resetToWorkspace
        ? workspaceColor
        : normalizeReportHex(parsed.data.appearance.color);
      if (!chosen) {
        return NextResponse.json({ error: "Choose a report colour." }, { status: 400 });
      }
      reportAppearance = { color: chosen };
      if (parsed.data.appearance.saveAsDefault && !parsed.data.appearance.resetToWorkspace) {
        const user = await prisma.user.findUnique({
          where: { id: loaded.agent.user.id },
          select: { pushNotificationPrefs: true },
        });
        await prisma.user.update({
          where: { id: loaded.agent.user.id },
          data: {
            pushNotificationPrefs: writeAgentReportColor(
              user?.pushNotificationPrefs,
              chosen,
            ) as Prisma.InputJsonValue,
          },
        });
        savedDefault = chosen;
      }
    }
    nextSnapshot = applyAgentSnapshotEdit(snapshot, {
      studioSession: parsed.data.studioSession,
      recipientName: parsed.data.recipientName,
      reportAppearance,
      leadChanged,
    }) as unknown as Prisma.InputJsonValue;
  }
  const updated = await prisma.cmaReport.update({
    where: { id: loaded.report.id },
    data: {
      ...(parsed.data.leadId !== undefined
        ? { leadId: parsed.data.leadId }
        : {}),
      ...(items
        ? {
            selectedComps: {
              version: CMA_JSON_VERSION,
              items,
            } as unknown as Prisma.InputJsonValue,
            analysis: analysis as unknown as Prisma.InputJsonValue,
          }
        : {}),
      ...(parsed.data.recommendedListPrice !== undefined
        ? { recommendedListPrice: parsed.data.recommendedListPrice }
        : {}),
      ...(parsed.data.recommendationNote !== undefined
        ? { recommendationNote: parsed.data.recommendationNote }
        : {}),
      ...(parsed.data.narrative !== undefined
        ? { narrative: parsed.data.narrative }
        : {}),
      ...(parsed.data.revoke ? { revokedAt: new Date() } : {}),
      ...(parsed.data.restoreShare ? { revokedAt: null } : {}),
      ...(nextSnapshot ? { subjectSnapshot: nextSnapshot } : {}),
    },
  });
  if (leadChanged && parsed.data.leadId) {
    await recordCmaCreated({
      leadId: parsed.data.leadId,
      reportId: loaded.report.id,
      actorUserId: loaded.agent.user.id,
    });
  }
  if (parsed.data.revoke && updated.leadId) {
    await recordCmaTimeline({
      leadId: updated.leadId,
      actorUserId: loaded.agent.user.id,
      type: "cma_invitation_revoked",
      body: "CMA invitation revoked.",
    });
  }
  return NextResponse.json({
    updatedAt: updated.updatedAt.toISOString(),
    revoked: Boolean(updated.revokedAt),
    analysis: analysis ?? loaded.report.analysis,
    invitationExpiresAt: readShareGrant(parseSubjectSnapshot(updated.subjectSnapshot))?.expiresAt ?? null,
    ...(savedDefault !== undefined ? { agentDefault: savedDefault } : {}),
    reportColor: parseSubjectSnapshot(updated.subjectSnapshot)?.reportAppearance?.color ?? null,
  });
}
