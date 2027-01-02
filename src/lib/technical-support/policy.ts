/**
 * Technical support authorization policy. Pure functions, no Prisma.
 * Default deny. No blanket write bypass.
 */

export const TECHNICAL_SUPPORT_COOKIE = "hz_tech_support";
export const TECHNICAL_MFA_COOKIE = "hz_tech_mfa";
export const TECHNICAL_SESSION_TTL_MS = 2 * 60 * 60 * 1000;
export const TECHNICAL_HANDOFF_TTL_MS = 2 * 60 * 1000;
export const TECHNICAL_GRANT_DEFAULT_MS = 60 * 60 * 1000;
export const TECHNICAL_MFA_TTL_MS = 12 * 60 * 60 * 1000;

export const TECHNICAL_READ_PERMISSIONS = [
  "website",
  "crm",
  "leads",
  "conversations",
  "marketing",
  "analytics",
] as const;

export const TECHNICAL_MUTATION_ACTIONS = [
  "EDIT_LEAD",
  "CHANGE_PIPELINE",
  "MANAGE_TASKS",
  "MANAGE_APPOINTMENTS",
  "EDIT_WEBSITE",
  "MODIFY_MARKETING",
  "SEND_COMMUNICATIONS",
] as const;

export type TechnicalMutationAction =
  (typeof TECHNICAL_MUTATION_ACTIONS)[number];

export const TECHNICAL_ALWAYS_DENIED_PREFIXES = [
  "/api/platform",
  "/api/admin/mls",
  "/api/stripe",
  "/api/notifications/test",
  "/platform",
] as const;

export function isTechnicalMutationAction(
  value: string,
): value is TechnicalMutationAction {
  return (TECHNICAL_MUTATION_ACTIONS as readonly string[]).includes(value);
}

export function classifyTechnicalMutation(input: {
  method: string;
  pathname: string;
}):
  | { kind: "read" }
  | { kind: "deny"; reason: string }
  | { kind: "grant"; action: TechnicalMutationAction } {
  const method = input.method.toUpperCase();
  const path = input.pathname.split("?")[0] ?? input.pathname;

  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    if (
      path.includes("/export") ||
      path.includes("/credentials") ||
      path.includes("/secret")
    ) {
      return { kind: "deny", reason: "SENSITIVE_READ" };
    }
    return { kind: "read" };
  }

  if (
    TECHNICAL_ALWAYS_DENIED_PREFIXES.some(
      (prefix) => path === prefix || path.startsWith(`${prefix}/`),
    )
  ) {
    return { kind: "deny", reason: "ALWAYS_DENIED" };
  }

  if (method === "DELETE" || path.includes("/delete") || path.includes("/remove")) {
    return { kind: "deny", reason: "DELETE_DENIED" };
  }

  if (path.includes("/conversation/read") || path.endsWith("/presence")) {
    return { kind: "deny", reason: "READ_SIDE_EFFECT" };
  }

  if (path.startsWith("/api/agent/leads") && path.includes("/status")) {
    return { kind: "grant", action: "CHANGE_PIPELINE" };
  }
  if (path.includes("/ai-assistant")) {
    return { kind: "deny", reason: "AI_GENERATION_DENIED" };
  }
  if (path.startsWith("/api/agent/leads") || path.startsWith("/api/agent/notes")) {
    return { kind: "grant", action: "EDIT_LEAD" };
  }
  if (path.startsWith("/api/agent/tasks") || path.startsWith("/api/mobile/v2/tasks")) {
    return { kind: "grant", action: "MANAGE_TASKS" };
  }
  if (path.startsWith("/api/agent/appointments")) {
    return { kind: "grant", action: "MANAGE_APPOINTMENTS" };
  }
  if (
    path.startsWith("/api/agent/marketing") ||
    path.startsWith("/api/agent/intelligent-automation")
  ) {
    return { kind: "grant", action: "MODIFY_MARKETING" };
  }
  if (
    path.includes("/conversation") ||
    path.startsWith("/api/agent/sms") ||
    path.startsWith("/api/agent/emails")
  ) {
    return { kind: "grant", action: "SEND_COMMUNICATIONS" };
  }
  if (
    path.startsWith("/api/agent/workspace") ||
    path.startsWith("/api/owner/listings") ||
    path.includes("/branding")
  ) {
    return { kind: "grant", action: "EDIT_WEBSITE" };
  }

  return { kind: "deny", reason: "UNSUPPORTED_MUTATION" };
}

export function hostnameMatchesSession(input: {
  requestHostname: string | null | undefined;
  sessionHostname: string;
}): boolean {
  const requestHost = input.requestHostname?.trim().toLowerCase() ?? "";
  const sessionHost = input.sessionHostname.trim().toLowerCase();
  return Boolean(requestHost) && requestHost === sessionHost;
}

export function sessionIsActive(input: {
  status: string;
  expiresAt: Date;
  revokedAt: Date | null;
  endedAt: Date | null;
  now?: Date;
}): boolean {
  const now = input.now ?? new Date();
  if (input.status !== "ACTIVE") return false;
  if (input.revokedAt || input.endedAt) return false;
  return input.expiresAt.getTime() > now.getTime();
}

export function staffMayAccessWorkspace(input: {
  staffStatus: string;
  accessScope: string;
  selectedWorkspaceIds: string[];
  workspaceId: string;
  globalDisabled: boolean;
  workspaceDisabled: boolean;
}): boolean {
  if (input.globalDisabled || input.workspaceDisabled) return false;
  if (input.staffStatus !== "ACTIVE") return false;
  if (input.accessScope === "ALL_CURRENT_AND_FUTURE") return true;
  return input.selectedWorkspaceIds.includes(input.workspaceId);
}

export function grantAllowsAction(input: {
  grants: Array<{
    action: string;
    expiresAt: Date;
    revokedAt: Date | null;
  }>;
  action: TechnicalMutationAction;
  now?: Date;
}): boolean {
  const now = input.now ?? new Date();
  return input.grants.some(
    (grant) =>
      grant.action === input.action &&
      !grant.revokedAt &&
      grant.expiresAt.getTime() > now.getTime(),
  );
}
