/**
 * Stage 5.12A — POST /api/mobile/v2/cma/[id]/find-comps
 * Re-run advanced engine and replace AUTO comps (keeps AGENT comps).
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import {
  authorizeMobileCmaWorkspace,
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
  parseSelectedComps,
  parseSubjectSnapshot,
} from "@/lib/cma/schema";
import { retainServerShareState } from "@/lib/cma/share-grant";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const criteriaSchema = z.object({
  expectedUpdatedAt: z.string().datetime().optional(),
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

export async function POST(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const access = await authorizeMobileCmaWorkspace(request);
    if (!access.ok) {
      return NextResponse.json(
        { ok: false, code: access.code, message: access.message },
        { status: access.status },
      );
    }

    const report = await findWorkspaceCma({
      id,
      workspaceId: access.workspaceId,
    });
    if (
      !report ||
      !canAccessCmaInWorkspace({
        role: access.role,
        cmaAgentId: report.agentId,
        userId: access.userId,
      })
    ) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", message: "CMA not found" },
        { status: 404 },
      );
    }

    const subjectMls = report.subjectMls ?? report.listingMls;
    const snapshot = parseSubjectSnapshot(report.subjectSnapshot);
    const body = await request.json().catch(() => null);
    const parsed = body ? criteriaSchema.safeParse(body) : null;
    if (parsed && !parsed.success) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid search criteria" },
        { status: 400 },
      );
    }
    if (parsed?.success && parsed.data.expectedUpdatedAt) {
      const expected = Date.parse(parsed.data.expectedUpdatedAt);
      if (!Number.isFinite(expected) || expected !== report.updatedAt.getTime()) {
        return NextResponse.json(
          { ok: false, code: "REVISION_CONFLICT", message: "Report revision changed." },
          { status: 409 },
        );
      }
    }
    const criteria = parsed?.success
      ? {
          radiusKm: parsed.data.radiusKm,
          soldAgeDays: parsed.data.soldAgeDays,
          expand: parsed.data.expand,
          soldLimit: parsed.data.soldLimit,
          competitionLimit: parsed.data.competitionLimit,
          boundary: parsed.data.boundary,
        }
      : undefined;
    const existing = parseSelectedComps(report.selectedComps);
    const agentKept = existing?.items.filter((c) => c.source === "AGENT") ?? [];
    const exclude = agentKept.map((c) => c.mlsNumber);

    const found = snapshot
      ? await findAdvancedCompsFromSubject({
          subject: snapshot,
          criteria,
          excludeMls: [...(subjectMls ? [subjectMls] : []), ...exclude],
          workspaceId: access.workspaceId,
        })
      : subjectMls
        ? await findAdvancedComps({
            subjectMls,
            excludeMls: exclude,
            workspaceId: access.workspaceId,
          })
        : { error: "Subject property could not be resolved" };
    if ("error" in found) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", message: found.error },
        { status: 404 },
      );
    }

    const merged = [
      ...found.selectedComps.filter(
        (c) => !exclude.includes(c.mlsNumber),
      ),
      ...agentKept,
    ];
    const analysis = analyzeSelectedComps(merged, found.analysis.widenStage);

    const updated = await prisma.cmaReport.update({
      where: { id: report.id },
      data: {
        subjectSnapshot: (snapshot
          ? retainServerShareState(snapshot, found.subject)
          : found.subject) as unknown as Prisma.InputJsonValue,
        selectedComps: {
          version: CMA_JSON_VERSION,
          items: merged,
        } as unknown as Prisma.InputJsonValue,
        analysis: analysis as unknown as Prisma.InputJsonValue,
        summary: found.summary,
        comps: merged.map((c) => ({
          mlsNumber: c.mlsNumber,
          addressLine: c.property.addressLine,
          unitNumber: c.property.unitNumber,
          city: c.property.city,
          community: c.property.community,
          status: c.property.status,
          listPrice: c.property.listPrice,
          soldPrice: c.property.soldPrice,
          beds: c.property.beds,
          bedsLabel: null,
          baths: c.property.baths,
          sqft: c.property.sqft,
          distanceKm: c.distanceKm,
          daysOnMarket: c.property.daysOnMarket,
          soldAt: c.property.soldAt,
        })) as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json({
      ok: true,
      data: {
        id: updated.id,
        selectedComps: merged,
        alternates: found.alternates.filter((comp) => !exclude.includes(comp.mlsNumber)),
        analysis,
        summary: found.summary,
        expansionNote: found.expansionNote,
        updatedAt: updated.updatedAt.toISOString(),
        candidateCount: found.candidateCount,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message },
      { status: 500 },
    );
  }
}
