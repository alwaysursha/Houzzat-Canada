import { normalizeToE164 } from "@/lib/sms/e164";

export function designatedMarketingTestEmail(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const value = env.MARKETING_TEST_EMAIL?.trim().toLowerCase() || "";
  return value.includes("@") ? value : null;
}

export function designatedMarketingTestPhone(
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  return normalizeToE164(env.MARKETING_TEST_PHONE);
}

export function isDesignatedMarketingTestEmail(
  email: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const allowed = designatedMarketingTestEmail(env);
  return Boolean(allowed && email.trim().toLowerCase() === allowed);
}

export function isDesignatedMarketingTestPhone(
  phone: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const allowed = designatedMarketingTestPhone(env);
  const normalized = normalizeToE164(phone);
  return Boolean(allowed && normalized && normalized === allowed);
}
