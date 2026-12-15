/**
 * Public CMA routes. A token alone never reveals sold data.
 */

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  evaluateCmaRecipientAccess,
  readShareGrant,
  type CmaAccessDenial,
} from "@/lib/cma/share-grant";
import { parseSubjectSnapshot, type CmaSubjectSnapshot } from "@/lib/cma/schema";
import type { CmaReport, Lead, User } from "@prisma/client";

export type PublicCmaReport = CmaReport & {
  agent: Pick<User, "name" | "email"> & {
    agentProfile: { phone: string | null; designation: string | null } | null;
  };
  lead: (Pick<Lead, "id"> & {
    customer: { name: string | null } | null;
  }) | null;
};

export type PublicCmaDecision = {
  report: PublicCmaReport;
  snapshot: CmaSubjectSnapshot | null;
  denial: CmaAccessDenial | null;
};

export async function decidePublicCmaAccess(token: string): Promise<PublicCmaDecision | null> {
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
          id: true,
          customer: { select: { name: true } },
        },
      },
    },
  });
  if (!report?.workspaceId) return null;
  const snapshot = parseSubjectSnapshot(report.subjectSnapshot);
  const session = await auth();
  const viewer = session?.user?.id
    ? await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          id: true,
          workspaceId: true,
          role: true,
          emailVerified: true,
          vowAcceptedAt: true,
          vowVersion: true,
        },
      })
    : null;
  const decision = evaluateCmaRecipientAccess({
    grant: readShareGrant(snapshot),
    revokedAt: report.revokedAt,
    reportWorkspaceId: report.workspaceId,
    viewer,
    now: new Date(),
  });
  return {
    report,
    snapshot,
    denial: decision.ok ? null : decision.reason,
  };
}
