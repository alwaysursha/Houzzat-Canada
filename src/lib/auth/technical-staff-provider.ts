import Credentials from "next-auth/providers/credentials";
import { extractTrustedRequestHostname } from "@/lib/tenancy/extract-request-hostname";
import { buildSyntheticRequestFromHeaders } from "@/lib/tenancy/auth-origin";
import {
  TECHNICAL_STAFF_PROVIDER_ID,
  authorizeTechnicalStaffCredentials,
} from "@/lib/technical-support/credentials";

export const technicalStaffProvider = Credentials({
  id: TECHNICAL_STAFF_PROVIDER_ID,
  name: "Technical staff",
  credentials: {
    email: { label: "Email", type: "email" },
    password: { label: "Password", type: "password" },
  },
  async authorize(credentials, request) {
    const email = credentials?.email?.toString() ?? "";
    const password = credentials?.password?.toString() ?? "";
    const synthetic =
      (await buildSyntheticRequestFromHeaders().catch(() => null)) ?? request;
    const hostname = synthetic
      ? extractTrustedRequestHostname(synthetic)
      : null;
    const user = await authorizeTechnicalStaffCredentials({
      email,
      password,
      hostname,
    });
    if (!user) return null;
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      image: user.image,
      role: user.role,
      isBuyer: user.isBuyer,
      isSeller: user.isSeller,
      activeMode: user.activeMode,
      workspaceId: null,
    };
  },
});
