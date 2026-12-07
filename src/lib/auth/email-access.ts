/**
 * Tenant-bound, single-use email access tokens.
 * Stored as hashes on VerificationToken. Raw tokens are never logged.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isConsumerRole } from "@/lib/roles";
import {
  EMAIL_ACCESS_LINK_KEEP,
  EMAIL_ACCESS_LINK_LIMIT,
  EMAIL_ACCESS_SIGNIN_LIMIT,
  EMAIL_LINK_TTL_MS,
  EMAIL_SIGNIN_TTL_MS,
  buildEmailAccessStartUrl,
  customerDestinationPath,
  emailAccessIdentifier,
  emailAccessIdentifierPrefix,
  generateEmailAccessToken,
  hashEmailAccessToken,
  interpretEmailAccessRow,
  isEmailAccessTokenShape,
  parseEmailAccessIdentifier,
  phoneBindData,
  type EmailAccessIdentifier,
  type EmailAccessPurpose,
} from "@/lib/auth/email-access-policy";

export type EmailAccessUser = {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  role: "BUYER" | "SELLER";
  isBuyer: boolean;
  isSeller: boolean;
  activeMode: "BUYER" | "SELLER";
  workspaceId: string;
};

export type ConsumedEmailAccess =
  | { ok: true; user: EmailAccessUser; access: EmailAccessIdentifier }
  | { ok: false; reason: "used" | "expired" | "tenant" | "staff" | "invalid" };

const userSelect = {
  id: true,
  email: true,
  name: true,
  image: true,
  role: true,
  isBuyer: true,
  isSeller: true,
  activeMode: true,
  workspaceId: true,
  disabledAt: true,
  phoneE164: true,
} as const;

export async function peekEmailAccessToken(raw: string): Promise<{
  userId: string;
  workspaceId: string;
  expires: Date;
  purpose: EmailAccessPurpose;
} | null> {
  if (!isEmailAccessTokenShape(raw)) return null;
  const row = await prisma.verificationToken.findUnique({
    where: { token: hashEmailAccessToken(raw) },
    select: { identifier: true, expires: true },
  });
  if (!row) return null;
  const parsed = parseEmailAccessIdentifier(row.identifier);
  if (!parsed) return null;
  return {
    userId: parsed.userId,
    workspaceId: parsed.workspaceId,
    expires: row.expires,
    purpose: parsed.purpose,
  };
}

async function trimLinkTokens(prefix: string, now: Date): Promise<void> {
  await prisma.verificationToken.deleteMany({
    where: { identifier: { startsWith: prefix }, expires: { lt: now } },
  });
  const live = await prisma.verificationToken.findMany({
    where: { identifier: { startsWith: prefix }, expires: { gt: now } },
    orderBy: { expires: "asc" },
    select: { token: true },
  });
  if (live.length < EMAIL_ACCESS_LINK_LIMIT) return;
  const drop = live.slice(0, Math.max(0, live.length - EMAIL_ACCESS_LINK_KEEP));
  if (drop.length === 0) return;
  await prisma.verificationToken.deleteMany({
    where: { token: { in: drop.map((row) => row.token) } },
  });
}

export async function issueEmailAccessToken(input: {
  workspaceId: string;
  userId: string;
  purpose: EmailAccessPurpose;
  pendingPhoneE164: string | null;
  ttlMs?: number;
}): Promise<string | null> {
  const user = await prisma.user.findFirst({
    where: { id: input.userId, workspaceId: input.workspaceId },
    select: { id: true, role: true, disabledAt: true, phoneE164: true },
  });
  if (!user || user.disabledAt || !isConsumerRole(user.role)) return null;
  if (
    input.pendingPhoneE164 &&
    user.phoneE164 &&
    user.phoneE164 !== input.pendingPhoneE164
  ) {
    return null;
  }

  const now = new Date();
  const prefix = emailAccessIdentifierPrefix({
    workspaceId: input.workspaceId,
    userId: input.userId,
    purpose: input.purpose,
  });
  switch (input.purpose) {
    case "link":
      await trimLinkTokens(prefix, now);
      break;
    case "signin": {
      const outstanding = await prisma.verificationToken.count({
        where: { identifier: { startsWith: prefix }, expires: { gt: now } },
      });
      if (outstanding >= EMAIL_ACCESS_SIGNIN_LIMIT) return null;
      break;
    }
    default: {
      const _exhaustive: never = input.purpose;
      return _exhaustive;
    }
  }

  const pending =
    input.purpose === "signin" && !user.phoneE164
      ? input.pendingPhoneE164
      : null;
  const raw = generateEmailAccessToken();
  const ttl =
    input.ttlMs ??
    (input.purpose === "signin" ? EMAIL_SIGNIN_TTL_MS : EMAIL_LINK_TTL_MS);
  await prisma.verificationToken.create({
    data: {
      identifier: emailAccessIdentifier({
        workspaceId: input.workspaceId,
        userId: input.userId,
        purpose: input.purpose,
        pendingPhoneE164: pending,
      }),
      token: hashEmailAccessToken(raw),
      expires: new Date(now.getTime() + ttl),
    },
  });
  return raw;
}

export async function consumeEmailAccessToken(
  raw: string,
  requestWorkspaceId: string,
): Promise<ConsumedEmailAccess> {
  if (!isEmailAccessTokenShape(raw) || !requestWorkspaceId) {
    return { ok: false, reason: "invalid" };
  }
  const hash = hashEmailAccessToken(raw);
  const now = new Date();

  let row: { identifier: string; expires: Date } | null = null;
  try {
    row = await prisma.$transaction(async (tx) => {
      const found = await tx.verificationToken.findUnique({
        where: { token: hash },
        select: { identifier: true, expires: true },
      });
      if (!found) return null;
      await tx.verificationToken.delete({ where: { token: hash } });
      return found;
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return { ok: false, reason: "used" };
    }
    throw error;
  }
  if (!row) return { ok: false, reason: "used" };

  const loaded = await prisma.user.findFirst({
    where: {
      id: parseEmailAccessIdentifier(row.identifier)?.userId ?? "",
      workspaceId: requestWorkspaceId,
    },
    select: userSelect,
  });
  const decision = interpretEmailAccessRow({
    identifier: row.identifier,
    expires: row.expires,
    now,
    requestWorkspaceId,
    role: loaded?.role ?? null,
    disabledAt: loaded?.disabledAt ?? null,
  });
  if (!decision.ok) return decision;
  if (
    !loaded ||
    loaded.workspaceId !== requestWorkspaceId ||
    (loaded.role !== "BUYER" && loaded.role !== "SELLER")
  ) {
    return { ok: false, reason: "invalid" };
  }
  const workspaceId = loaded.workspaceId;
  if (!workspaceId) return { ok: false, reason: "invalid" };

  const pending = decision.access.pendingPhoneE164;
  if (pending && !loaded.phoneE164) {
    await prisma.user.updateMany({
      where: {
        id: loaded.id,
        workspaceId: requestWorkspaceId,
        phoneE164: null,
      },
      data: phoneBindData(pending),
    });
  }

  return {
    ok: true,
    access: decision.access,
    user: {
      id: loaded.id,
      email: loaded.email,
      name: loaded.name,
      image: loaded.image,
      role: loaded.role === "SELLER" ? "SELLER" : "BUYER",
      isBuyer: loaded.isBuyer,
      isSeller: loaded.isSeller,
      activeMode: loaded.activeMode === "SELLER" ? "SELLER" : "BUYER",
      workspaceId,
    },
  };
}

export async function countOutstandingSignInTokens(input: {
  workspaceId: string;
  userId: string;
}): Promise<number> {
  return prisma.verificationToken.count({
    where: {
      identifier: {
        startsWith: emailAccessIdentifierPrefix({
          workspaceId: input.workspaceId,
          userId: input.userId,
          purpose: "signin",
        }),
      },
      expires: { gt: new Date() },
    },
  });
}

/**
 * Wrap a tenant URL with a single-use access link.
 * Returns null when the URL should stay unchanged.
 */
export async function sealCustomerEmailHref(input: {
  workspaceId: string;
  userId: string;
  href: string;
}): Promise<string | null> {
  try {
    const destination = customerDestinationPath(input.href);
    if (!destination) return null;
    const origin = new URL(input.href).origin;
    const raw = await issueEmailAccessToken({
      workspaceId: input.workspaceId,
      userId: input.userId,
      purpose: "link",
      pendingPhoneE164: null,
    });
    if (!raw) return null;
    return buildEmailAccessStartUrl(origin, raw, destination);
  } catch {
    console.error("[email-access] seal failed");
    return null;
  }
}
