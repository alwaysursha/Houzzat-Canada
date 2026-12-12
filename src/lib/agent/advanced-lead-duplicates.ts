/**
 * Duplicate leads are workspace-scoped. The same email or phone may exist
 * on another tenant. A user in this workspace with no lead is not a duplicate.
 */

import type { Prisma } from "@prisma/client";

export type DuplicateField = "email" | "phone";

export type WorkspaceIdentityRow = {
  leadId: string;
  assignedAgentId: string | null;
  email: string | null;
  phoneE164: string | null;
};

export type DuplicateMatch = {
  field: DuplicateField;
  leadId: string;
  assignedAgentId: string | null;
};

export class LeadAlreadyExistsError extends Error {
  readonly code = "LEAD_ALREADY_EXISTS" as const;

  constructor(readonly matches: DuplicateMatch[]) {
    super("LEAD_ALREADY_EXISTS");
    this.name = "LeadAlreadyExistsError";
  }
}

export function isLeadAlreadyExistsError(
  error: unknown,
): error is LeadAlreadyExistsError {
  return error instanceof LeadAlreadyExistsError;
}

export function workspaceLeadDuplicateUserWhere(
  workspaceId: string,
  email: string,
  phoneE164: string | null,
): Prisma.UserWhereInput {
  const identity: Prisma.UserWhereInput[] = [{ email }];
  if (phoneE164) identity.push({ phoneE164 });
  return {
    workspaceId,
    OR: identity,
    leads: { some: { workspaceId } },
  };
}

export function matchWorkspaceLeadDuplicates(input: {
  email: string | null;
  phoneE164: string | null;
  rows: WorkspaceIdentityRow[];
}): DuplicateMatch[] {
  const matches: DuplicateMatch[] = [];
  const seen = new Set<string>();
  for (const row of input.rows) {
    if (input.email && row.email === input.email) {
      const key = `email:${row.leadId}`;
      if (!seen.has(key)) {
        seen.add(key);
        matches.push({
          field: "email",
          leadId: row.leadId,
          assignedAgentId: row.assignedAgentId,
        });
      }
    }
    if (input.phoneE164 && row.phoneE164 === input.phoneE164) {
      const key = `phone:${row.leadId}`;
      if (!seen.has(key)) {
        seen.add(key);
        matches.push({
          field: "phone",
          leadId: row.leadId,
          assignedAgentId: row.assignedAgentId,
        });
      }
    }
  }
  return matches;
}

export function visibleDuplicateMatches(
  matches: DuplicateMatch[],
  canSee: (match: DuplicateMatch) => boolean,
): { field: DuplicateField; leadId?: string }[] {
  return matches.map((match) =>
    canSee(match)
      ? { field: match.field, leadId: match.leadId }
      : { field: match.field },
  );
}

export function advisoryLockKeys(
  workspaceId: string,
  email: string | null,
  phoneE164: string | null,
): string[] {
  const keys: string[] = [];
  if (email) keys.push(`${workspaceId}:e:${email}`);
  if (phoneE164) keys.push(`${workspaceId}:p:${phoneE164}`);
  keys.sort();
  return keys;
}
