import { cookies } from "next/headers";
import {
  TECHNICAL_MFA_COOKIE,
  TECHNICAL_MFA_TTL_MS,
} from "@/lib/technical-support/policy";
import { signValue, verifySignedValue } from "@/lib/technical-support/crypto";

export function mfaCookieValue(staffId: string): string {
  const exp = Date.now() + TECHNICAL_MFA_TTL_MS;
  return signValue(`${staffId}:${exp}`);
}

export async function readVerifiedMfaStaffId(): Promise<string | null> {
  const jar = await cookies();
  const raw = verifySignedValue(jar.get(TECHNICAL_MFA_COOKIE)?.value);
  if (!raw) return null;
  const [staffId, expRaw] = raw.split(":");
  const exp = Number(expRaw);
  if (!staffId || !Number.isFinite(exp) || exp < Date.now()) return null;
  return staffId;
}
