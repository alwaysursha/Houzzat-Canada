/**
 * Isolated Mobile Web session checks for the Dev app.
 *
 * The WebView follows the existing HouzzatPRO sign-in flow. This module never
 * reads cookies, passwords, or bearer tokens. It only compares the public
 * session identity fields the website already returns to the signed-in page.
 */

import {
  isApprovedStagingPage,
  isBlockedStagingPage,
  resolveMobileApiBase,
} from "./mobile-api-base";
import { configuredStagingWebOrigin, isDevFlavor, isStagingMode } from "./variant-flags";

export const WEB_SIGN_IN_URL = "https://app.houzzatpro.com/pro/sign-in";

/** The selected server's sign-in page. Staging mode does not open production. */
export function activeWebSignInUrl(): string | null {
  const decision = resolveMobileApiBase({
    devFlavor: isDevFlavor(),
    configuredOrigin: configuredStagingWebOrigin(),
  });
  if (!decision.ok) return null;
  return `${decision.webOrigin}/pro/sign-in`;
}

const PLATFORM_ZONE = "houzzatpro.com";
const BOOTSTRAP_HOST = "app.houzzatpro.com";

/** Mirrors production RESERVED_PLATFORM_WORKSPACE_SLUGS. Fail closed if a slug is reserved. */
const RESERVED_SLUGS = [
  "www",
  "api",
  "admin",
  "app",
  "billing",
  "mail",
  "status",
  "support",
  "help",
  "docs",
  "cdn",
  "static",
  "assets",
  "staging",
] as const;

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export const WEB_CRM_MODULES = {
  leads: { path: "/agent/leads", title: "Lead tools", admin: false },
  chats: { path: "/agent/chats", title: "Chat tools", admin: false },
  search: { path: "/agent/search", title: "Draw-area search", admin: false },
  profile: { path: "/agent/profile", title: "Profile", admin: false },
  team: { path: "/agent/team", title: "Team launchpads", admin: false },
  inbox: { path: "/agent/inbox", title: "Inbox", admin: false },
  tasks: { path: "/agent/tasks", title: "Task assignment", admin: false },
  overview: { path: "/admin", title: "Command Centre overview", admin: true },
  visitors: { path: "/admin/visitors", title: "Visitor analytics", admin: true },
  analytics: { path: "/admin/analytics", title: "Workspace analytics", admin: true },
  templates: { path: "/admin/email-templates", title: "Email templates", admin: true },
} as const;

export type WebCrmModuleId = keyof typeof WEB_CRM_MODULES;

export type SessionProbe = {
  email: string;
  userId: string;
  workspaceId: string;
};

export type SessionAlignment = "unsigned" | "pending" | "match" | "mismatch";

export type NavigationDecision = "allow" | "external" | "block";

export type PageHostKind = "workspace" | "signin" | "other";

export function platformWorkspaceHost(rawSlug: string): string | null {
  const slug = rawSlug.trim().toLowerCase();
  if (!SLUG_RE.test(slug)) return null;
  if ((RESERVED_SLUGS as readonly string[]).includes(slug)) return null;
  return `${slug}.${PLATFORM_ZONE}`;
}

export function alignmentHosts(input: {
  slug: string;
  publicOrigin?: string | null;
}): string[] {
  const hosts: string[] = [];
  const platform = platformWorkspaceHost(input.slug);
  if (platform) hosts.push(platform);
  if (!input.publicOrigin) return hosts;
  try {
    const host = new URL(input.publicOrigin).hostname.toLowerCase();
    if (
      (host === PLATFORM_ZONE || host.endsWith(`.${PLATFORM_ZONE}`)) &&
      !hosts.includes(host)
    ) {
      hosts.push(host);
    }
  } catch {
    return hosts;
  }
  return hosts;
}

const LEAD_RESOURCE_RE = /^\/agent\/leads\/[A-Za-z0-9_-]+$/;
const ONLINE_LEADS_RE = /^\/agent\/leads\?online=1(?:&view=(?:mine|team|pond))?$/;

export const FULL_ONLINE_LEADS_PATH = "/agent/leads?online=1";

/**
 * Module root, one lead profile, or the existing online=1 leads query.
 * Any other path or query falls back to the module root.
 */
export function safeResourcePath(
  moduleId: WebCrmModuleId,
  path: string | undefined,
): string {
  const base = WEB_CRM_MODULES[moduleId].path;
  if (!path || path === base) return base;
  if (moduleId !== "leads") return base;
  if (LEAD_RESOURCE_RE.test(path) || ONLINE_LEADS_RE.test(path)) return path;
  return base;
}

export function moduleStartUrl(
  moduleId: WebCrmModuleId,
  hosts: string[],
  path?: string,
): string | null {
  const resource = safeResourcePath(moduleId, path);
  if (isStagingMode()) {
    const origin = configuredStagingWebOrigin().replace(/\/+$/, "");
    if (!origin) return null;
    return `${origin}${resource}`;
  }
  const host = hosts[0];
  if (!host) return null;
  return `https://${host}${resource}`;
}

export function moduleAllowed(moduleId: WebCrmModuleId, role: string): boolean {
  if (!WEB_CRM_MODULES[moduleId].admin) return true;
  return role === "OWNER" || role === "ADMIN";
}

export function parseSessionProbe(raw: string): SessionProbe | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.type !== "houzzat-session") return null;
  if (
    typeof record.email !== "string" ||
    typeof record.userId !== "string" ||
    typeof record.workspaceId !== "string"
  ) {
    return null;
  }
  if (
    record.email.length > 320 ||
    record.userId.length > 128 ||
    record.workspaceId.length > 128
  ) {
    return null;
  }
  return {
    email: record.email,
    userId: record.userId,
    workspaceId: record.workspaceId,
  };
}

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function alignSession(input: {
  probe: SessionProbe;
  nativeEmail: string;
  nativeUserId: string;
  nativeWorkspaceId: string;
  pageUrl: string;
  alignmentHosts: string[];
}): SessionAlignment {
  const email = input.probe.email.trim().toLowerCase();
  if (!email) return "unsigned";
  if (email !== input.nativeEmail.trim().toLowerCase()) return "mismatch";
  const userId = input.probe.userId.trim();
  if (userId && input.nativeUserId && userId !== input.nativeUserId) {
    return "mismatch";
  }
  const workspaceId = input.probe.workspaceId.trim();
  if (workspaceId && workspaceId !== input.nativeWorkspaceId) return "mismatch";
  const host = hostnameOf(input.pageUrl);
  if (!host) return "mismatch";
  if (input.alignmentHosts.includes(host)) return "match";
  if (
    host === BOOTSTRAP_HOST ||
    host === PLATFORM_ZONE ||
    isApprovedStagingPage(input.pageUrl)
  ) {
    return "pending";
  }
  return "mismatch";
}

export function pageHostKind(url: string, hosts: string[]): PageHostKind {
  const host = hostnameOf(url);
  if (!host) return "other";
  if (hosts.includes(host)) return "workspace";
  if (host === BOOTSTRAP_HOST || isApprovedStagingPage(url) || isAuthProviderHost(host)) {
    return "signin";
  }
  return "other";
}

function isAuthProviderHost(host: string): boolean {
  return (
    host === "accounts.google.com" ||
    host === "accounts.youtube.com" ||
    host.endsWith(".google.com") ||
    host.endsWith(".googleapis.com") ||
    host.endsWith(".gstatic.com")
  );
}

function isHouzzatHost(host: string): boolean {
  return (
    host === "houzzat.com" ||
    host.endsWith(".houzzat.com") ||
    host === PLATFORM_ZONE ||
    host.endsWith(`.${PLATFORM_ZONE}`)
  );
}

/**
 * Before alignment, follow the same hosts the production Capacitor shell allows.
 * After alignment, stay on this workspace, the bootstrap host, and the sign-in provider.
 */
export function loadDecision(
  url: string,
  alignedHosts: string[] | null,
): NavigationDecision {
  if (url === "about:blank") return "allow";
  if (isStagingMode()) {
    return isApprovedStagingPage(url) ? "allow" : "block";
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "block";
  }
  if (isBlockedStagingPage(url)) return "block";
  const host = parsed.hostname.toLowerCase();
  const approvedStaging = isApprovedStagingPage(url);
  if (parsed.protocol !== "https:" && !approvedStaging) return "block";
  if (!isHouzzatHost(host) && !isAuthProviderHost(host) && !approvedStaging) {
    return "external";
  }
  if (!alignedHosts) return "allow";
  if (
    alignedHosts.includes(host) ||
    host === BOOTSTRAP_HOST ||
    approvedStaging ||
    isAuthProviderHost(host)
  ) {
    return "allow";
  }
  return "external";
}

/** Reads only email, user id, and workspace id. Never cookies or tokens. */
export const SESSION_PROBE_SCRIPT = `
(function () {
  function post(email, userId, workspaceId) {
    if (!window.ReactNativeWebView) return;
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: "houzzat-session",
      email: email || "",
      userId: userId || "",
      workspaceId: workspaceId || ""
    }));
  }
  fetch("/api/auth/session", { credentials: "include" })
    .then(function (response) { return response.ok ? response.json() : null; })
    .then(function (session) {
      var user = session && session.user ? session.user : null;
      post(
        user && typeof user.email === "string" ? user.email : "",
        user && typeof user.id === "string" ? user.id : "",
        user && typeof user.workspaceId === "string" ? user.workspaceId : ""
      );
    })
    .catch(function () { post("", "", ""); });
})();
true;
`;
