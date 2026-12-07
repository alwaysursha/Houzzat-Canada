import Credentials from "next-auth/providers/credentials";
import { consumeEmailAccessToken } from "@/lib/auth/email-access";
import { EMAIL_ACCESS_PROVIDER_ID } from "@/lib/auth/email-access-policy";
import { resolveHostnameWorkspaceForAuth } from "@/lib/auth/session-workspace-binding";
import { buildSyntheticRequestFromHeaders } from "@/lib/tenancy/auth-origin";
import { validateTenantCredentialsAuth } from "@/lib/tenancy/tenant-auth-boundary";

/** Auth.js provider. The token is consumed only inside this authorize() call. */
export const emailAccessProvider = Credentials({
  id: EMAIL_ACCESS_PROVIDER_ID,
  name: "Email access",
  credentials: {
    token: { label: "Token", type: "text" },
  },
  async authorize(credentials, request) {
    const token = credentials?.token?.toString() ?? "";
    const synthetic =
      (await buildSyntheticRequestFromHeaders().catch(() => null)) ?? request;
    const host = await resolveHostnameWorkspaceForAuth(synthetic);
    if (!host.ok || host.isPlatform || !host.workspaceId) return null;

    const consumed = await consumeEmailAccessToken(token, host.workspaceId);
    if (!consumed.ok) return null;

    const authCheck = await validateTenantCredentialsAuth({
      userId: consumed.user.id,
      userRole: consumed.user.role,
      request: synthetic,
    });
    if (!authCheck.ok) return null;

    return {
      id: consumed.user.id,
      email: consumed.user.email,
      name: consumed.user.name,
      image: consumed.user.image,
      role: consumed.user.role,
      isBuyer: consumed.user.isBuyer,
      isSeller: consumed.user.isSeller,
      activeMode: consumed.user.activeMode,
      workspaceId: authCheck.workspaceId ?? consumed.user.workspaceId,
    };
  },
});
