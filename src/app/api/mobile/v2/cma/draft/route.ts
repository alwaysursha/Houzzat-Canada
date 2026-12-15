/**
 * POST /api/mobile/v2/cma/draft
 * Creates one workspace CMA draft. Manual subjects are not written to MLS.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertLeadInWorkspace,
  authorizeMobileCmaWorkspace,
} from "@/lib/cma/access";
import { recordCmaCreated } from "@/lib/cma/issue-invitation";
import { saveStudioDraft } from "@/lib/cma/studio-draft";
import {
  STUDIO_PROPERTY_TYPES,
  buildStudioSubject,
} from "@/lib/cma/studio-subject";

export const runtime = "nodejs";

const draftSchema = z.object({
  leadId: z.string().trim().min(1).max(128).nullable().optional(),
  recipientName: z.string().trim().max(120).nullable().optional(),
  subject: z.object({
    origin: z.enum(["MLS", "HISTORICAL", "MANUAL"]),
    mlsNumber: z.string().trim().max(64).nullable().optional(),
    addressLine: z.string().trim().min(1).max(200),
    unitNumber: z.string().trim().max(32).nullable().optional(),
    city: z.string().trim().min(1).max(80),
    province: z.string().trim().max(32).nullable().optional(),
    postalCode: z.string().trim().max(16).nullable().optional(),
    community: z.string().trim().max(80).nullable().optional(),
    propertyType: z.enum(STUDIO_PROPERTY_TYPES),
    beds: z.number().nullable(),
    baths: z.number().nullable(),
    sqft: z.number().int().positive().nullable().optional(),
    lat: z.number(),
    lng: z.number(),
    yearBuilt: z.number().int().nullable().optional(),
    parkingSpaces: z.number().int().nonnegative().nullable().optional(),
    lotSizeArea: z.string().trim().max(80).nullable().optional(),
    garageType: z.string().trim().max(80).nullable().optional(),
    features: z.string().trim().max(500).nullable().optional(),
    conditionNote: z.string().trim().max(500).nullable().optional(),
    agentNotes: z.string().trim().max(2000).nullable().optional(),
  }),
});

export async function POST(request: Request) {
  try {
    const access = await authorizeMobileCmaWorkspace(request);
    if (!access.ok) {
      return NextResponse.json(
        { ok: false, code: access.code, message: access.message },
        { status: access.status },
      );
    }

    const json: unknown = await request.json().catch(() => null);
    if (!json || typeof json !== "object" || Array.isArray(json)) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid body" },
        { status: 400 },
      );
    }
    if ("workspaceId" in json || "userId" in json) {
      return NextResponse.json(
        {
          ok: false,
          code: "VALIDATION_ERROR",
          message: "workspaceId/userId not accepted",
        },
        { status: 400 },
      );
    }

    const parsed = draftSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "Invalid CMA input" },
        { status: 400 },
      );
    }

    const subject = buildStudioSubject(parsed.data.subject);
    if (!subject.ok) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: subject.message },
        { status: 400 },
      );
    }

    if (parsed.data.leadId) {
      const leadOk = await assertLeadInWorkspace({
        leadId: parsed.data.leadId,
        workspaceId: access.workspaceId,
        userId: access.userId,
        role: access.role,
      });
      if (!leadOk.ok) {
        return NextResponse.json(
          { ok: false, code: leadOk.code, message: leadOk.message },
          { status: leadOk.status },
        );
      }
    }

    const report = await saveStudioDraft({
      workspaceId: access.workspaceId,
      agentId: access.userId,
      leadId: parsed.data.leadId ?? null,
      recipientName: parsed.data.recipientName,
      subject: subject.subject,
    });
    if (report.leadId) {
      await recordCmaCreated({
        leadId: report.leadId,
        reportId: report.id,
        actorUserId: access.userId,
      });
    }

    return NextResponse.json({
      ok: true,
      data: {
        id: report.id,
        token: report.token,
        updatedAt: report.updatedAt.toISOString(),
        subject: subject.subject,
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
