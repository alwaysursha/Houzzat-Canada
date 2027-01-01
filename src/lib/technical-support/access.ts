/**
 * Technical staff workspace authorization helpers.
 * SELECTED is default deny. ALL_CURRENT_AND_FUTURE is the only future-tenant scope.
 */

export const TECHNICAL_ACCESS_SCOPES = [
  "SELECTED",
  "ALL_CURRENT_AND_FUTURE",
] as const;

export type TechnicalAccessScope = (typeof TECHNICAL_ACCESS_SCOPES)[number];

export class TechnicalAccessAdminError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 400, code = "INVALID_ACCESS") {
    super(message);
    this.name = "TechnicalAccessAdminError";
    this.status = status;
    this.code = code;
  }
}

export function parseTechnicalAccessScope(value: unknown): TechnicalAccessScope {
  switch (value) {
    case "SELECTED":
    case "ALL_CURRENT_AND_FUTURE":
      return value;
    default:
      throw new TechnicalAccessAdminError(
        "Access scope must be SELECTED or ALL_CURRENT_AND_FUTURE",
        400,
        "INVALID_ACCESS_SCOPE",
      );
  }
}

export function normalizeWorkspaceIds(value: unknown): string[] {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    throw new TechnicalAccessAdminError(
      "Workspace IDs must be an array",
      400,
      "INVALID_WORKSPACE_IDS",
    );
  }
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== "string" || !entry.trim()) {
      throw new TechnicalAccessAdminError(
        "Each workspace ID must be a non-empty string",
        400,
        "INVALID_WORKSPACE_ID",
      );
    }
    const id = entry.trim();
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function assertWorkspaceIdsAreCurrent(
  workspaceIds: string[],
  currentWorkspaceIds: string[],
) {
  const allowed = new Set(currentWorkspaceIds);
  for (const workspaceId of workspaceIds) {
    if (!allowed.has(workspaceId)) {
      throw new TechnicalAccessAdminError(
        "One or more workspace IDs are not valid current workspaces",
        400,
        "INVALID_WORKSPACE_ID",
      );
    }
  }
}

export function authorizedWorkspaceIds(input: {
  accessScope: string;
  selectedWorkspaceIds: string[];
  currentWorkspaceIds: string[];
}): string[] {
  if (input.accessScope === "ALL_CURRENT_AND_FUTURE") {
    return [...input.currentWorkspaceIds];
  }
  const current = new Set(input.currentWorkspaceIds);
  return input.selectedWorkspaceIds.filter((id) => current.has(id));
}

export function removedWorkspaceIds(
  previousAuthorizedIds: string[],
  nextAuthorizedIds: string[],
): string[] {
  const next = new Set(nextAuthorizedIds);
  return previousAuthorizedIds.filter((id) => !next.has(id));
}

export function isBroadTechnicalAccess(input: {
  accessScope: TechnicalAccessScope;
  workspaceIds: string[];
  currentWorkspaceIds: string[];
}): boolean {
  switch (input.accessScope) {
    case "ALL_CURRENT_AND_FUTURE":
      return true;
    case "SELECTED": {
      if (input.currentWorkspaceIds.length === 0) return false;
      if (input.workspaceIds.length !== input.currentWorkspaceIds.length) {
        return false;
      }
      const selected = new Set(input.workspaceIds);
      return input.currentWorkspaceIds.every((id) => selected.has(id));
    }
    default: {
      const _exhaustive: never = input.accessScope;
      return _exhaustive;
    }
  }
}

export function describeSavedTechnicalAccess(input: {
  accessScope: string;
  selectedWorkspaceIds: string[];
  currentWorkspaceIds: string[];
}): { label: string; selectedCount: number } {
  if (input.accessScope === "ALL_CURRENT_AND_FUTURE") {
    return {
      label: "All current and future workspaces",
      selectedCount: input.currentWorkspaceIds.length,
    };
  }
  const selectedCount = authorizedWorkspaceIds({
    accessScope: "SELECTED",
    selectedWorkspaceIds: input.selectedWorkspaceIds,
    currentWorkspaceIds: input.currentWorkspaceIds,
  }).length;
  if (selectedCount === 0) {
    return { label: "No workspaces authorized", selectedCount: 0 };
  }
  if (
    isBroadTechnicalAccess({
      accessScope: "SELECTED",
      workspaceIds: input.selectedWorkspaceIds,
      currentWorkspaceIds: input.currentWorkspaceIds,
    })
  ) {
    return { label: "All current workspaces", selectedCount };
  }
  return { label: "Selected workspaces only", selectedCount };
}
