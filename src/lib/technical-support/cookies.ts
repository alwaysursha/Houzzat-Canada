import {
  TECHNICAL_MFA_TTL_MS,
  TECHNICAL_SESSION_TTL_MS,
} from "@/lib/technical-support/policy";

export function technicalCookieBase() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
}

export function technicalSupportCookieOptions() {
  return {
    ...technicalCookieBase(),
    maxAge: Math.floor(TECHNICAL_SESSION_TTL_MS / 1000),
  };
}

export function technicalMfaCookieOptions() {
  return {
    ...technicalCookieBase(),
    maxAge: Math.floor(TECHNICAL_MFA_TTL_MS / 1000),
  };
}

export function technicalClearedCookieOptions() {
  return {
    ...technicalCookieBase(),
    maxAge: 0,
  };
}
