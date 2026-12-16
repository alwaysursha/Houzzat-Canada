/**
 * Persists a CMA Studio draft on CmaReport only.
 * Never creates or updates Listing rows.
 */

import type { Prisma } from "@prisma/client";
import type { CmaSubjectSnapshot } from "@/lib/cma/schema";
import { CMA_JSON_VERSION } from "@/lib/cma/schema";
import { prisma } from "@/lib/prisma";

export async function saveStudioDraft(input: {
  workspaceId: string;
  agentId: string;
  leadId: string | null;
  recipientName?: string | null;
  subject: CmaSubjectSnapshot;
  reportColor?: string | null;
}) {
  const { shareGrant: _clientGrant, ...subject } = input.subject;
  const snapshot = {
    ...subject,
    recipientName: input.recipientName?.trim() || subject.recipientName?.trim() || null,
    ...(input.reportColor ? { reportAppearance: { color: input.reportColor } } : {}),
  };
  const mls =
    input.subject.origin === "MANUAL" ? null : input.subject.mlsNumber;
  return prisma.cmaReport.create({
    data: {
      workspaceId: input.workspaceId,
      agentId: input.agentId,
      leadId: input.leadId,
      listingMls: mls,
      subjectMls: mls,
      subjectAddress: input.subject.addressLine,
      city: input.subject.city,
      community: input.subject.community,
      beds: input.subject.beds,
      baths: input.subject.baths,
      lat: input.subject.lat,
      lng: input.subject.lng,
      summary: "Draft CMA. Comparable search has not been run.",
      comps: [],
      subjectSnapshot: snapshot as unknown as Prisma.InputJsonValue,
      selectedComps: {
        version: CMA_JSON_VERSION,
        items: [],
      } as unknown as Prisma.InputJsonValue,
    },
  });
}
