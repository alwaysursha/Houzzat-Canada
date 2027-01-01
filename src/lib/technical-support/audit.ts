import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type TechnicalAuditDb = PrismaClient | Prisma.TransactionClient;

export async function writeTechnicalAuditEvent(
  input: {
    staffId?: string | null;
    sessionId?: string | null;
    workspaceId?: string | null;
    hostname?: string | null;
    action: string;
    summary: string;
    metadata?: Prisma.InputJsonValue;
  },
  db: TechnicalAuditDb = prisma,
) {
  await db.technicalAuditEvent.create({
    data: {
      staffId: input.staffId ?? null,
      sessionId: input.sessionId ?? null,
      workspaceId: input.workspaceId ?? null,
      hostname: input.hostname ?? null,
      action: input.action,
      summary: input.summary,
      metadata: input.metadata,
    },
  });
}
