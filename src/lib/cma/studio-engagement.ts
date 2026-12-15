/**
 * CMA engagement events.
 * Writes an audit row. Does not update the CMA report, so a view cannot
 * change the draft revision the agent is editing.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const CMA_ENGAGEMENT_ACTIONS = [
  "CMA_VIEWED",
  "CMA_LINK_COPIED",
  "CMA_EMAIL_SENT",
] as const;

export type CmaEngagementAction = (typeof CMA_ENGAGEMENT_ACTIONS)[number];

export type CmaEngagementWrite = {
  action: CmaEngagementAction;
  entityType: "CmaReport";
  entityId: string;
  summary: string;
  meta: { workspaceId: string | null };
};

function engagementSummary(action: CmaEngagementAction): string {
  switch (action) {
    case "CMA_VIEWED":
      return "CMA share link opened.";
    case "CMA_LINK_COPIED":
      return "CMA share link copied.";
    case "CMA_EMAIL_SENT":
      return "CMA emailed to the attached client.";
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

export function cmaEngagementWrite(input: {
  action: CmaEngagementAction;
  reportId: string;
  workspaceId: string | null;
}): CmaEngagementWrite {
  return {
    action: input.action,
    entityType: "CmaReport",
    entityId: input.reportId,
    summary: engagementSummary(input.action),
    meta: { workspaceId: input.workspaceId },
  };
}

export async function recordCmaEngagement(input: {
  action: CmaEngagementAction;
  reportId: string;
  workspaceId: string | null;
  actorId?: string | null;
}): Promise<void> {
  const row = cmaEngagementWrite(input);
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? undefined,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        summary: row.summary,
        meta: row.meta as Prisma.InputJsonValue,
      },
    });
  } catch {
    // A failed audit write must not block the report or the share page.
  }
}

export async function listCmaEngagement(input: {
  reportId: string;
  workspaceId: string;
}): Promise<Array<{ action: string; summary: string; createdAt: string }> | null> {
  const report = await prisma.cmaReport.findFirst({
    where: { id: input.reportId, workspaceId: input.workspaceId },
    select: { id: true },
  });
  if (!report) return null;
  const rows = await prisma.auditLog.findMany({
    where: {
      entityType: "CmaReport",
      entityId: input.reportId,
      action: { in: [...CMA_ENGAGEMENT_ACTIONS] },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { action: true, summary: true, createdAt: true },
  });
  return rows.map((row) => ({
    action: row.action,
    summary: row.summary,
    createdAt: row.createdAt.toISOString(),
  }));
}
