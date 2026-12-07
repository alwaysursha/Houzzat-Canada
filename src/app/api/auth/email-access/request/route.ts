import { NextResponse } from "next/server";
import { z } from "zod";
import {
  countOutstandingSignInTokens,
  issueEmailAccessToken,
} from "@/lib/auth/email-access";
import { renderEmailAccessEmail } from "@/lib/auth/email-access-mail";
import {
  buildEmailAccessStartUrl,
  decideEmailAccessRequest,
} from "@/lib/auth/email-access-policy";
import { safeInternalCallbackUrl } from "@/lib/auth/safe-callback-url";
import { normalizeIdentityEmail } from "@/lib/auth/workspace-identity";
import { sendAndLogClientEmail } from "@/lib/email/client-send";
import { isResendConfigured } from "@/lib/email/config";
import { prisma } from "@/lib/prisma";
import { normalizeToE164 } from "@/lib/sms/e164";
import { resolveRequestTenancy } from "@/lib/tenancy/resolve-request-tenancy";

const schema = z.object({
  email: z.string().trim().email().max(200),
  phone: z.string().trim().min(7).max(32),
  callbackUrl: z.string().max(2000).optional(),
});

const GENERIC = NextResponse.json({ ok: true });

/**
 * Ask for a one-time email link. The response does not reveal whether
 * the tenant account exists. Matching the email and mobile number does
 * not create a session.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return GENERIC;

  const tenancy = await resolveRequestTenancy(request);
  if (!tenancy.ok) return GENERIC;

  const email = normalizeIdentityEmail(parsed.data.email);
  const phone = normalizeToE164(parsed.data.phone);
  const account = await prisma.user.findFirst({
    where: { workspaceId: tenancy.workspaceId, email },
    select: {
      id: true,
      role: true,
      disabledAt: true,
      phoneE164: true,
      name: true,
    },
  });
  const outstanding = account
    ? await countOutstandingSignInTokens({
        workspaceId: tenancy.workspaceId,
        userId: account.id,
      })
    : 0;
  const decision = decideEmailAccessRequest({
    account: account
      ? {
          role: account.role,
          disabledAt: account.disabledAt,
          phoneE164: account.phoneE164,
        }
      : null,
    submittedPhoneE164: phone,
    outstandingSignInTokens: outstanding,
  });
  switch (decision.action) {
    case "ignore":
      return GENERIC;
    case "send":
      break;
    default: {
      const _exhaustive: never = decision;
      return _exhaustive;
    }
  }
  if (!account || !isResendConfigured()) return GENERIC;

  const raw = await issueEmailAccessToken({
    workspaceId: tenancy.workspaceId,
    userId: account.id,
    purpose: "signin",
    pendingPhoneE164: decision.pendingPhoneE164,
  });
  if (!raw) return GENERIC;

  const nextPath = safeInternalCallbackUrl(parsed.data.callbackUrl, "/account");
  const accessUrl = buildEmailAccessStartUrl(tenancy.origin, raw, nextPath);
  const rendered = renderEmailAccessEmail({
    brandName: tenancy.brand.displayName || "your real estate team",
    accessUrl,
  });
  try {
    await sendAndLogClientEmail({
      to: email,
      rendered,
      stream: "notify",
      customerId: account.id,
      logToCrm: false,
    });
  } catch {
    console.error("[email-access] send failed");
  }
  return GENERIC;
}
