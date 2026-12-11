import { resolveMobileApiBase } from "./mobile-api-base";
import { configuredStagingWebOrigin, isDevFlavor } from "./variant-flags";

function activeMobileBase(): string {
  const decision = resolveMobileApiBase({
    devFlavor: isDevFlavor(),
    configuredOrigin: configuredStagingWebOrigin(),
  });
  if (!decision.ok) throw new Error(decision.reason);
  return decision.base;
}

export function authOrigin(mobileBase: string = activeMobileBase()): string {
  return mobileBase.replace(/\/api\/mobile\/v2\/?$/, "");
}

export function forgotPasswordRequest(email: string): { url: string; body: { email: string } } {
  return {
    url: `${authOrigin()}/api/auth/forgot-password`,
    body: { email: email.trim() },
  };
}

export function resetPasswordRequest(input: {
  token: string;
  password: string;
}): { url: string; body: { token: string; password: string } } {
  return {
    url: `${authOrigin()}/api/auth/reset-password`,
    body: { token: input.token.trim(), password: input.password },
  };
}
