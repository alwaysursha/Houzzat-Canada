/**
 * Smart Email Login decisions.
 * No database, no session creation, and no token redemption.
 * Callers must resolve the workspace from the request host before using these.
 */

import { createHash, randomBytes } from "node:crypto";
import {
  EMAIL_ACCESS_COOKIE,
  EMAIL_ACCESS_OTP_OFFER_COOKIE,
  EMAIL_ACCESS_PROVIDER_ID,
  isPublicEmailDestination,
} from "@/lib/auth/email-access-constants";
import { safeInternalCallbackUrl } from "@/lib/auth/safe-callback-url";
import { isConsumerRole, isStaffRole } from "@/lib/roles";

export {
  EMAIL_ACCESS_COOKIE,
  EMAIL_ACCESS_OTP_OFFER_COOKIE,
  EMAIL_ACCESS_PROVIDER_ID,
  isPublicEmailDestination,
};
export const EMAIL_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const EMAIL_SIGNIN_TTL_MS = 60 * 60 * 1000;
export const EMAIL_ACCESS_COOKIE_MAX_AGE_SECONDS = 15 * 60;
export const EMAIL_ACCESS_SIGNIN_LIMIT = 5;
export const EMAIL_ACCESS_LINK_LIMIT = 40;
export const EMAIL_ACCESS_LINK_KEEP = 20;

const TOKEN_SHAPE = /^[a-f0-9]{64}$/;
const IDENTIFIER_PREFIX = "email-access:ws:";

export type EmailAccessPurpose = "link" | "signin";

export type EmailAccessAccount = {
  role: string;
  disabledAt: Date | null;
  phoneE164: string | null;
};

export type EmailAccessRequestDecision =
  | {
      action: "ignore";
      reason:
        | "no_account"
        | "disabled"
        | "staff"
        | "phone_mismatch"
        | "invalid_phone"
        | "rate_limited";
    }
  | { action: "send"; pendingPhoneE164: string | null };

export type EmailAccessIdentifier = {
  workspaceId: string;
  userId: string;
  purpose: EmailAccessPurpose;
  pendingPhoneE164: string | null;
};

export function hashEmailAccessToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function generateEmailAccessToken(): string {
  return randomBytes(32).toString("hex");
}

export function isEmailAccessTokenShape(value: string): boolean {
  return TOKEN_SHAPE.test(value);
}

export function emailAccessIdentifier(input: {
  workspaceId: string;
  userId: string;
  purpose: EmailAccessPurpose;
  pendingPhoneE164: string | null;
}): string {
  const phone = input.pendingPhoneE164 ?? "-";
  return `${IDENTIFIER_PREFIX}${input.workspaceId}:${input.userId}:${input.purpose}:${phone}`;
}

export function emailAccessIdentifierPrefix(input: {
  workspaceId: string;
  userId: string;
  purpose: EmailAccessPurpose;
}): string {
  return `${IDENTIFIER_PREFIX}${input.workspaceId}:${input.userId}:${input.purpose}:`;
}

export function parseEmailAccessIdentifier(
  identifier: string,
): EmailAccessIdentifier | null {
  if (!identifier.startsWith(IDENTIFIER_PREFIX)) return null;
  const parts = identifier.slice(IDENTIFIER_PREFIX.length).split(":");
  if (parts.length !== 4) return null;
  const [workspaceId, userId, purpose, phone] = parts;
  if (!workspaceId || !userId) return null;
  if (purpose !== "link" && purpose !== "signin") return null;
  if (phone === "-") {
    return { workspaceId, userId, purpose, pendingPhoneE164: null };
  }
  if (!/^\+[1-9]\d{7,14}$/.test(phone ?? "")) return null;
  return {
    workspaceId,
    userId,
    purpose,
    pendingPhoneE164: phone ?? null,
  };
}

/**
 * Email and mobile matching never creates a session.
 * A matching mobile number only allows a one-time email link to be sent.
 * An empty stored number can be attached later, only after that link is redeemed.
 */
export function decideEmailAccessRequest(input: {
  account: EmailAccessAccount | null;
  submittedPhoneE164: string | null;
  outstandingSignInTokens: number;
}): EmailAccessRequestDecision {
  if (!input.submittedPhoneE164) {
    return { action: "ignore", reason: "invalid_phone" };
  }
  if (input.outstandingSignInTokens >= EMAIL_ACCESS_SIGNIN_LIMIT) {
    return { action: "ignore", reason: "rate_limited" };
  }
  const account = input.account;
  if (!account) return { action: "ignore", reason: "no_account" };
  if (account.disabledAt) return { action: "ignore", reason: "disabled" };
  if (isStaffRole(account.role) || !isConsumerRole(account.role)) {
    return { action: "ignore", reason: "staff" };
  }
  if (account.phoneE164) {
    if (account.phoneE164 !== input.submittedPhoneE164) {
      return { action: "ignore", reason: "phone_mismatch" };
    }
    return { action: "send", pendingPhoneE164: null };
  }
  return { action: "send", pendingPhoneE164: input.submittedPhoneE164 };
}

export function customerDestinationPath(href: string): string | null {
  try {
    const url = new URL(href);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    if (
      url.pathname.startsWith("/api/auth/email-access") ||
      url.pathname.startsWith("/auth/email-access")
    ) {
      return null;
    }
    const path = `${url.pathname}${url.search}`;
    const safe = safeInternalCallbackUrl(path, "");
    if (!safe) return null;
    return safe;
  } catch {
    return null;
  }
}

export function buildEmailAccessStartUrl(
  origin: string,
  rawToken: string,
  nextPath: string,
): string {
  const url = new URL("/api/auth/email-access/start", origin);
  url.searchParams.set("token", rawToken);
  url.searchParams.set("next", safeInternalCallbackUrl(nextPath, "/"));
  return url.toString();
}

export function isTenantCustomerAccessUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname.length === 0) return false;
    if (url.username || url.password) return false;
    if (url.pathname === "/auth/sign-in") return url.searchParams.size === 0;
    if (url.pathname !== "/api/auth/email-access/start") return false;
    const token = url.searchParams.get("token") ?? "";
    if (!isEmailAccessTokenShape(token)) return false;
    const next = url.searchParams.get("next") ?? "";
    return next.startsWith("/") && !next.startsWith("//");
  } catch {
    return false;
  }
}

export function welcomeAccessPath(profiles: {
  buyer: boolean;
  seller: boolean;
}): "/account" | "/owner" {
  if (profiles.seller && !profiles.buyer) return "/owner";
  return "/account";
}

/**
 * Opening an email link never redeems the token.
 * A session that already matches this tenant user goes straight to the page.
 */
export function emailAccessArrival(input: {
  sessionUserId: string | null;
  requestWorkspaceId: string | null;
  token: { userId: string; workspaceId: string; expires: Date } | null;
  now: Date;
}): { consume: false; go: "destination" | "confirm" } {
  const token = input.token;
  if (
    token &&
    input.sessionUserId &&
    input.requestWorkspaceId &&
    input.sessionUserId === token.userId &&
    input.requestWorkspaceId === token.workspaceId &&
    token.expires.getTime() > input.now.getTime()
  ) {
    return { consume: false, go: "destination" };
  }
  return { consume: false, go: "confirm" };
}

export type EmailAccessClickGo = "destination" | "confirm" | "sign-in";

/**
 * Click handling that never redeems a token.
 * A live token still asks for Continue when no matching session exists.
 * An expired, used, or wrong-tenant token opens a public listing or search.
 * Protected pages fall back to email-and-mobile sign-in and keep `next`.
 * An active session opens the destination on a later click.
 */
export function emailAccessClick(input: {
  sessionUserId: string | null;
  requestWorkspaceId: string | null;
  token: { userId: string; workspaceId: string; expires: Date } | null;
  tokenPresented: boolean;
  nextPath: string;
  now: Date;
}): { consume: false; go: EmailAccessClickGo } {
  const token = input.token;
  const live =
    token != null &&
    input.requestWorkspaceId != null &&
    token.workspaceId === input.requestWorkspaceId &&
    token.expires.getTime() > input.now.getTime();

  if (
    live &&
    token &&
    input.sessionUserId &&
    input.sessionUserId === token.userId
  ) {
    return { consume: false, go: "destination" };
  }
  if (live && input.tokenPresented) {
    return { consume: false, go: "confirm" };
  }
  if (input.sessionUserId && input.requestWorkspaceId) {
    return { consume: false, go: "destination" };
  }
  if (isPublicEmailDestination(input.nextPath)) {
    return { consume: false, go: "destination" };
  }
  return { consume: false, go: "sign-in" };
}

export type EmailAccessRedeemReason =
  | "used"
  | "expired"
  | "tenant"
  | "staff"
  | "invalid";

export function interpretEmailAccessRow(input: {
  identifier: string;
  expires: Date;
  now: Date;
  requestWorkspaceId: string;
  role: string | null;
  disabledAt: Date | null;
}):
  | { ok: true; access: EmailAccessIdentifier }
  | { ok: false; reason: EmailAccessRedeemReason } {
  if (input.expires.getTime() <= input.now.getTime()) {
    return { ok: false, reason: "expired" };
  }
  const access = parseEmailAccessIdentifier(input.identifier);
  if (!access) return { ok: false, reason: "invalid" };
  if (access.workspaceId !== input.requestWorkspaceId) {
    return { ok: false, reason: "tenant" };
  }
  if (!input.role || isStaffRole(input.role) || !isConsumerRole(input.role)) {
    return { ok: false, reason: "staff" };
  }
  if (input.disabledAt) return { ok: false, reason: "invalid" };
  return { ok: true, access };
}

export function phoneBindData(phoneE164: string): {
  phone: string;
  phoneE164: string;
} {
  return { phone: phoneE164, phoneE164 };
}

export function shouldOfferPhoneOtp(input: {
  phoneE164: string | null;
  phoneOtpVerifiedAt: Date | null;
}): boolean {
  return Boolean(input.phoneE164) && input.phoneOtpVerifiedAt == null;
}

export function redactEmailAccessSecrets(value: string): string {
  return value.replace(/([?&#]token=)[a-f0-9]{32,}/gi, "$1redacted");
}

export type MemoryEmailAccessToken = {
  hash: string;
  identifier: string;
  expires: Date;
};

/** Single-use removal. A second call for the same hash finds nothing. */
export function takeMemoryEmailAccessToken(
  tokens: MemoryEmailAccessToken[],
  hash: string,
): MemoryEmailAccessToken | null {
  const index = tokens.findIndex((row) => row.hash === hash);
  if (index < 0) return null;
  const [row] = tokens.splice(index, 1);
  return row ?? null;
}
