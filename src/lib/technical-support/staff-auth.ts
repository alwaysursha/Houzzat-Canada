import { auth } from "@/lib/auth";
import { extractTrustedRequestHostname } from "@/lib/tenancy/extract-request-hostname";
import { isHouzzatProAppBootstrapHost } from "@/lib/tenancy/platform-hostname";
import { isHouzzatVercelTestHost } from "@/lib/auth/pro-sign-in-routing";
import { readVerifiedMfaStaffId } from "@/lib/technical-support/mfa";
import {
  loadActiveTechnicalStaffForUser,
  readTechnicalAccessGlobalDisabled,
} from "@/lib/technical-support/session";

export class TechnicalStaffAuthError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(message: string, status = 403, code = "TECHNICAL_FORBIDDEN") {
    super(message);
    this.name = "TechnicalStaffAuthError";
    this.status = status;
    this.code = code;
  }
}

export function isTechnicalStaffAuthHost(hostname: string | null | undefined) {
  return (
    isHouzzatProAppBootstrapHost(hostname) || isHouzzatVercelTestHost(hostname)
  );
}

export async function requireTechnicalStaff(request?: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    throw new TechnicalStaffAuthError("Authentication required", 401, "AUTH_REQUIRED");
  }
  if (request) {
    const hostname = extractTrustedRequestHostname(request);
    if (!isTechnicalStaffAuthHost(hostname)) {
      throw new TechnicalStaffAuthError(
        "Technical access is only available on the HouzzatPRO platform host",
        403,
        "PLATFORM_HOST_REQUIRED",
      );
    }
  }
  const staff = await loadActiveTechnicalStaffForUser(userId);
  if (!staff || staff.status !== "ACTIVE" || staff.user.disabledAt) {
    throw new TechnicalStaffAuthError(
      "Technical staff access required",
      403,
      "TECHNICAL_STAFF_REQUIRED",
    );
  }
  return staff;
}

export async function requireTechnicalStaffWithMfa(request?: Request) {
  const staff = await requireTechnicalStaff(request);
  if (!staff.mfaEnabledAt || !staff.mfaSecretEnc) {
    throw new TechnicalStaffAuthError("MFA enrollment required", 403, "MFA_REQUIRED");
  }
  const verified = await readVerifiedMfaStaffId();
  if (verified !== staff.id) {
    throw new TechnicalStaffAuthError("MFA verification required", 403, "MFA_REQUIRED");
  }
  return staff;
}

export async function technicalStaffStatusForUser(userId: string) {
  const staff = await loadActiveTechnicalStaffForUser(userId);
  if (!staff || staff.status !== "ACTIVE" || staff.user.disabledAt) {
    return { technicalStaff: false as const };
  }
  return {
    technicalStaff: true as const,
    mfaEnabled: Boolean(staff.mfaEnabledAt),
    globalDisabled: await readTechnicalAccessGlobalDisabled(),
  };
}

export function sanitizeTechnicalNextPath(raw: string | null | undefined): string {
  const path = raw?.trim() || "/agent";
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("://")) {
    return "/agent";
  }
  if (
    path === "/" ||
    path.startsWith("/agent") ||
    path.startsWith("/technical/customer") ||
    path.startsWith("/listings") ||
    path.startsWith("/search") ||
    path.startsWith("/properties")
  ) {
    return path;
  }
  return "/agent";
}
