import { TechnicalSupportBanner } from "@/components/technical-support/TechnicalSupportBanner";
import { buildSyntheticRequestFromHeaders } from "@/lib/tenancy/auth-origin";
import { resolveTechnicalSupportSession } from "@/lib/technical-support/session";

export async function TechnicalSupportBannerSlot() {
  const request = await buildSyntheticRequestFromHeaders();
  if (!request) return null;
  const support = await resolveTechnicalSupportSession(request);
  if (!support) return null;
  return (
    <TechnicalSupportBanner
      workspaceName={support.workspaceName}
      readOnly={support.grants.length === 0}
      expiresAt={support.expiresAt.toISOString()}
      grants={support.grants.map((grant) => grant.action)}
    />
  );
}
