/**
 * Workspace membership rules for reading a CMA. No database access.
 */

export type CmaMemberRole = "OWNER" | "ADMIN" | "AGENT";

export function memberCanReadCma(input: {
  role: CmaMemberRole;
  cmaAgentId: string;
  userId: string;
}): boolean {
  switch (input.role) {
    case "OWNER":
    case "ADMIN":
      return true;
    case "AGENT":
      return input.cmaAgentId === input.userId;
    default: {
      const unknownRole: never = input.role;
      return unknownRole;
    }
  }
}

export function workspaceScopedCmaFilter(input: {
  id: string;
  workspaceId: string;
}): { id: string; workspaceId: string } {
  return { id: input.id, workspaceId: input.workspaceId };
}
