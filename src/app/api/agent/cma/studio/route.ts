/**
 * Agent CRM CMA Studio drafts and subject search.
 * Workspace comes from the authenticated agent context, not the request body.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAgentContextForRequest } from "@/lib/agent";
import { assertLeadInWorkspace } from "@/lib/cma/access";
import { toSubjectSnapshot } from "@/lib/cma/engine";
import { recordCmaCreated } from "@/lib/cma/issue-invitation";
import { saveStudioDraft } from "@/lib/cma/studio-draft";
import {
  normalizeReportHex,
  readAgentReportColor,
} from "@/lib/cma/report-appearance";
import { resolveWorkspaceBrand } from "@/lib/tenancy/resolve-workspace-brand";
import {
  STUDIO_PROPERTY_TYPES,
  buildStudioSubject,
} from "@/lib/cma/studio-subject";
import { prisma } from "@/lib/prisma";
import { cmaStatusAllowed, resolveCmaMlsAccess } from "@/lib/cma/mls-access";

export const runtime = "nodejs";

function draftLibraryStatus(
  recommendedListPrice: number | null,
  selectedComps: unknown,
): "Draft" | "In review" | "Priced" {
  if (recommendedListPrice != null) return "Priced";
  const items =
    selectedComps &&
    typeof selectedComps === "object" &&
    "items" in selectedComps &&
    Array.isArray(selectedComps.items)
      ? selectedComps.items
      : [];
  return items.length > 0 ? "In review" : "Draft";
}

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

export async function GET(request: Request) {
  const agent = await requireAgentContextForRequest(request);
  if (!agent?.workspaceId || !agent.workspaceRole) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(request.url);
  if (url.searchParams.get("drafts") === "1") {
    const rows = await prisma.cmaReport.findMany({
      where: {
        workspaceId: agent.workspaceId,
        ...(agent.workspaceRole === "AGENT" ? { agentId: agent.user.id } : {}),
      },
      orderBy: { updatedAt: "desc" },
      take: 30,
      select: {
        id: true,
        subjectAddress: true,
        city: true,
        subjectMls: true,
        createdAt: true,
        updatedAt: true,
        revokedAt: true,
        recommendedListPrice: true,
        selectedComps: true,
      },
    });
    const mlsNumbers = rows
      .map((row) => row.subjectMls)
      .filter((mls): mls is string => Boolean(mls));
    const covers =
      mlsNumbers.length === 0
        ? []
        : await prisma.listingMedia.findMany({
            where: {
              isPrimary: true,
              listing: { mlsNumber: { in: mlsNumbers } },
            },
            select: { url: true, listing: { select: { mlsNumber: true } } },
          });
    const coverByMls = new Map(
      covers.map((media) => [media.listing.mlsNumber, media.url]),
    );
    return NextResponse.json({
      drafts: rows.map((row) => ({
        id: row.id,
        address: row.subjectAddress,
        city: row.city,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        revoked: Boolean(row.revokedAt),
        status: draftLibraryStatus(row.recommendedListPrice, row.selectedComps),
        coverUrl: row.subjectMls ? coverByMls.get(row.subjectMls) ?? null : null,
      })),
    });
  }
  const client = url.searchParams.get("client")?.trim() ?? "";
  if (client.length >= 2) {
    const leads = await prisma.lead.findMany({
      where: {
        workspaceId: agent.workspaceId,
        OR: [
          { prospectName: { contains: client, mode: "insensitive" } },
          { prospectEmail: { contains: client, mode: "insensitive" } },
          { prospectPhone: { contains: client, mode: "insensitive" } },
        ],
      },
      take: 8,
      select: {
        id: true,
        prospectName: true,
        prospectEmail: true,
        prospectPhone: true,
        prospectHomeAddress: true,
      },
    });
    return NextResponse.json({
      clients: leads.map((lead) => ({
        id: lead.id,
        name: lead.prospectName,
        email: lead.prospectEmail,
        phone: lead.prospectPhone,
        address: lead.prospectHomeAddress,
      })),
    });
  }
  const q = url.searchParams.get("q")?.trim() ?? "";
  if (q.length < 3) {
    return NextResponse.json({ items: [] });
  }
  const access = await resolveCmaMlsAccess(agent.workspaceId);
  if (!access.canReadActive && !access.canReadSold && !access.canReadHistory) {
    return NextResponse.json({ items: [] });
  }
  const rows = await prisma.listing.findMany({
    where: {
      dataSource: "mls",
      transactionType: "SALE",
      OR: [
        { mlsNumber: { contains: q, mode: "insensitive" } },
        { addressLine: { contains: q, mode: "insensitive" } },
        { postalCode: { contains: q, mode: "insensitive" } },
      ],
    },
    take: 8,
    orderBy: { updatedAtMls: "desc" },
    select: {
      mlsNumber: true,
      addressLine: true,
      city: true,
      status: true,
      listPrice: true,
      soldPrice: true,
      soldAt: true,
      beds: true,
      baths: true,
      sqft: true,
      yearBuilt: true,
      parkingSpaces: true,
      lat: true,
      lng: true,
      propertyType: true,
      postalCode: true,
      community: true,
    },
  });
  return NextResponse.json({
    items: rows
      .filter((row) => cmaStatusAllowed(row.status, access))
      .map((row) => ({
        ...row,
        soldPrice: access.canReadSold ? row.soldPrice : null,
        soldAt: access.canReadSold ? row.soldAt?.toISOString() ?? null : null,
      })),
  });
}

export async function POST(request: Request) {
  const agent = await requireAgentContextForRequest(request);
  if (!agent?.workspaceId || !agent.workspaceRole) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = draftSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid CMA input" }, { status: 400 });
  }
  if (parsed.data.leadId) {
    const leadOk = await assertLeadInWorkspace({
      leadId: parsed.data.leadId,
      workspaceId: agent.workspaceId,
      userId: agent.user.id,
      role: agent.workspaceRole,
    });
    if (!leadOk.ok) {
      return NextResponse.json({ error: leadOk.message }, { status: leadOk.status });
    }
  }

  const incoming = parsed.data.subject;
  let subjectResult = buildStudioSubject(incoming);
  if (incoming.origin !== "MANUAL") {
    const mls = incoming.mlsNumber?.trim();
    if (!mls) {
      return NextResponse.json(
        { error: "Choose the listing record for this property." },
        { status: 400 },
      );
    }
    const listing = await prisma.listing.findFirst({
      where: { mlsNumber: mls, dataSource: "mls" },
    });
    if (!listing) {
      return NextResponse.json(
        { error: "Property could not be resolved." },
        { status: 404 },
      );
    }
    const snapshot = toSubjectSnapshot(
      listing as unknown as Parameters<typeof toSubjectSnapshot>[0],
    );
    subjectResult = {
      ok: true,
      subject: {
        ...snapshot,
        origin: incoming.origin,
        province: incoming.province ?? snapshot.province ?? "ON",
        beds: incoming.beds ?? snapshot.beds,
        baths: incoming.baths ?? snapshot.baths,
        sqft: incoming.sqft ?? snapshot.sqft,
        yearBuilt: incoming.yearBuilt ?? snapshot.yearBuilt,
        parkingSpaces: incoming.parkingSpaces ?? snapshot.parkingSpaces,
        lotSizeArea: incoming.lotSizeArea ?? snapshot.lotSizeArea ?? null,
        garageType: incoming.garageType ?? snapshot.garageType ?? null,
        features: incoming.features ?? snapshot.features ?? null,
        conditionNote: incoming.conditionNote ?? snapshot.conditionNote ?? null,
        agentNotes: incoming.agentNotes ?? snapshot.agentNotes ?? null,
      },
    };
  }
  if (!subjectResult.ok) {
    return NextResponse.json({ error: subjectResult.message }, { status: 400 });
  }

  const [brand, prefs] = await Promise.all([
    resolveWorkspaceBrand(agent.workspaceId, { scope: "workspace" }),
    prisma.user.findUnique({
      where: { id: agent.user.id },
      select: { pushNotificationPrefs: true },
    }),
  ]);
  const reportColor =
    readAgentReportColor(prefs?.pushNotificationPrefs) ??
    normalizeReportHex(brand.colors.primary);
  const report = await saveStudioDraft({
    workspaceId: agent.workspaceId,
    agentId: agent.user.id,
    leadId: parsed.data.leadId ?? null,
    recipientName: parsed.data.recipientName,
    subject: subjectResult.subject,
    reportColor,
  });
  if (report.leadId) {
    await recordCmaCreated({
      leadId: report.leadId,
      reportId: report.id,
      actorUserId: agent.user.id,
    });
  }
  return NextResponse.json({
    id: report.id,
    token: report.token,
    updatedAt: report.updatedAt.toISOString(),
    subject: subjectResult.subject,
  });
}
