/**
 * Dedicated platform-only technical staff credential check.
 * Does not use PlatformOperator or tenant WorkspaceMember records.
 */
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { normalizeIdentityEmail } from "@/lib/auth/workspace-identity";
import { isTechnicalStaffAuthHost } from "@/lib/technical-support/staff-auth";
import { TECHNICAL_STAFF_PROVIDER_ID } from "@/lib/technical-support/credentials-constants";

export { TECHNICAL_STAFF_PROVIDER_ID };

export type TechnicalStaffCredentialUser = {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  role: "BUYER" | "SELLER" | "AGENT" | "ADMIN";
  isBuyer: boolean;
  isSeller: boolean;
  activeMode: "BUYER" | "SELLER";
  password: string | null;
  disabledAt: Date | null;
  workspaceId: string | null;
};

export type TechnicalStaffCredentialRecord = {
  id: string;
  status: "ACTIVE" | "DISABLED";
  user: TechnicalStaffCredentialUser;
};

export type TechnicalStaffCredentialDeps = {
  findStaffByEmail?: (
    email: string,
  ) => Promise<TechnicalStaffCredentialRecord | null>;
  verifyPassword?: (password: string, storedHash: string) => Promise<boolean>;
};

async function defaultFindStaffByEmail(
  email: string,
): Promise<TechnicalStaffCredentialRecord | null> {
  const staff = await prisma.technicalStaff.findFirst({
    where: {
      user: {
        email,
        workspaceId: null,
      },
    },
    select: {
      id: true,
      status: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          image: true,
          role: true,
          isBuyer: true,
          isSeller: true,
          activeMode: true,
          password: true,
          disabledAt: true,
          workspaceId: true,
        },
      },
    },
  });
  if (!staff) return null;
  return staff;
}

export async function authorizeTechnicalStaffCredentials(input: {
  email: string;
  password: string;
  hostname: string | null | undefined;
  deps?: TechnicalStaffCredentialDeps;
}): Promise<TechnicalStaffCredentialUser | null> {
  if (!isTechnicalStaffAuthHost(input.hostname)) {
    return null;
  }

  const email = normalizeIdentityEmail(input.email);
  const password = input.password;
  if (!email || !password) {
    return null;
  }

  const findStaff = input.deps?.findStaffByEmail ?? defaultFindStaffByEmail;
  const staff = await findStaff(email);
  if (!staff) return null;
  if (staff.status !== "ACTIVE") return null;
  if (staff.user.disabledAt) return null;
  if (staff.user.workspaceId != null) return null;
  if (!staff.user.password) return null;

  const verifyPassword =
    input.deps?.verifyPassword ??
    ((submitted, storedHash) => bcrypt.compare(submitted, storedHash));
  const valid = await verifyPassword(password, staff.user.password);
  if (!valid) return null;

  return staff.user;
}

export async function userIsTechnicalStaff(userId: string): Promise<boolean> {
  const staff = await prisma.technicalStaff.findUnique({
    where: { userId },
    select: { id: true },
  });
  return Boolean(staff);
}
