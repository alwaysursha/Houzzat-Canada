/**
 * Smart Email Login decisions. No database, email, or session writes.
 * Run: pnpm smart-email-login:selftest
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EMAIL_ACCESS_SIGNIN_LIMIT,
  buildEmailAccessStartUrl,
  customerDestinationPath,
  decideEmailAccessRequest,
  emailAccessArrival,
  emailAccessClick,
  emailAccessIdentifier,
  generateEmailAccessToken,
  hashEmailAccessToken,
  interpretEmailAccessRow,
  isEmailAccessTokenShape,
  parseEmailAccessIdentifier,
  phoneBindData,
  redactEmailAccessSecrets,
  shouldOfferPhoneOtp,
  takeMemoryEmailAccessToken,
  welcomeAccessPath,
  type MemoryEmailAccessToken,
} from "../src/lib/auth/email-access-policy";
import { safeInternalCallbackUrl } from "../src/lib/auth/safe-callback-url";

const NOW = new Date("2026-12-05T18:00:00.000Z");
const HOUR = 60 * 60 * 1000;

function account(patch?: {
  role?: string;
  phoneE164?: string | null;
  disabledAt?: Date | null;
}) {
  return {
    role: patch?.role ?? "BUYER",
    disabledAt: patch?.disabledAt ?? null,
    phoneE164: patch?.phoneE164 === undefined ? "+14165550100" : patch.phoneE164,
  };
}

function main() {
  const signedIn = emailAccessArrival({
    sessionUserId: "user-a",
    requestWorkspaceId: "ws-houzzat",
    token: {
      userId: "user-a",
      workspaceId: "ws-houzzat",
      expires: new Date(NOW.getTime() + HOUR),
    },
    now: NOW,
  });
  assert.equal(signedIn.consume, false);
  assert.equal(signedIn.go, "destination");

  const signedOut = emailAccessArrival({
    sessionUserId: null,
    requestWorkspaceId: "ws-houzzat",
    token: {
      userId: "user-a",
      workspaceId: "ws-houzzat",
      expires: new Date(NOW.getTime() + HOUR),
    },
    now: NOW,
  });
  assert.equal(signedOut.consume, false);
  assert.equal(signedOut.go, "confirm");

  const withPhone = decideEmailAccessRequest({
    account: account(),
    submittedPhoneE164: "+14165550100",
    outstandingSignInTokens: 0,
  });
  assert.deepEqual(withPhone, { action: "send", pendingPhoneE164: null });

  const withoutPhone = decideEmailAccessRequest({
    account: account({ phoneE164: null }),
    submittedPhoneE164: "+14165550199",
    outstandingSignInTokens: 0,
  });
  assert.deepEqual(withoutPhone, {
    action: "send",
    pendingPhoneE164: "+14165550199",
  });

  const skipped = phoneBindData("+14165550199");
  assert.deepEqual(Object.keys(skipped).sort(), ["phone", "phoneE164"]);
  assert.equal("phoneOtpVerifiedAt" in skipped, false);

  assert.equal(
    shouldOfferPhoneOtp({
      phoneE164: "+14165550100",
      phoneOtpVerifiedAt: null,
    }),
    true,
  );
  assert.equal(
    shouldOfferPhoneOtp({
      phoneE164: "+14165550100",
      phoneOtpVerifiedAt: NOW,
    }),
    false,
  );

  const expired = interpretEmailAccessRow({
    identifier: emailAccessIdentifier({
      workspaceId: "ws-houzzat",
      userId: "user-a",
      purpose: "link",
      pendingPhoneE164: null,
    }),
    expires: new Date(NOW.getTime() - 1000),
    now: NOW,
    requestWorkspaceId: "ws-houzzat",
    role: "BUYER",
    disabledAt: null,
  });
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.reason, "expired");

  const tokens: MemoryEmailAccessToken[] = [
    {
      hash: "hash-1",
      identifier: "email-access:ws:ws-houzzat:user-a:link:-",
      expires: new Date(NOW.getTime() + HOUR),
    },
  ];
  assert.ok(takeMemoryEmailAccessToken(tokens, "hash-1"));
  assert.equal(takeMemoryEmailAccessToken(tokens, "hash-1"), null);

  const listingNext =
    "/listing/10-fixture-lane-niagara/X1?utm_source=houzzat&utm_medium=email&utm_campaign=property_alert&utm_content=X1";
  const liveToken = {
    userId: "user-a",
    workspaceId: "ws-houzzat",
    expires: new Date(NOW.getTime() + HOUR),
  };
  const firstClick = emailAccessClick({
    sessionUserId: null,
    requestWorkspaceId: "ws-houzzat",
    token: liveToken,
    tokenPresented: true,
    nextPath: listingNext,
    now: NOW,
  });
  assert.equal(firstClick.consume, false);
  assert.equal(firstClick.go, "confirm");

  const secondClick = emailAccessClick({
    sessionUserId: "user-a",
    requestWorkspaceId: "ws-houzzat",
    token: null,
    tokenPresented: true,
    nextPath: "/account/chat?compose=1",
    now: NOW,
  });
  assert.equal(secondClick.consume, false);
  assert.equal(secondClick.go, "destination");

  const usedPublic = emailAccessClick({
    sessionUserId: null,
    requestWorkspaceId: "ws-houzzat",
    token: null,
    tokenPresented: true,
    nextPath: listingNext,
    now: NOW,
  });
  assert.equal(usedPublic.consume, false);
  assert.equal(usedPublic.go, "destination");
  assert.match(listingNext, /utm_campaign=property_alert/);
  assert.match(listingNext, /utm_content=X1/);

  const expiredPublic = emailAccessClick({
    sessionUserId: null,
    requestWorkspaceId: "ws-houzzat",
    token: {
      userId: "user-a",
      workspaceId: "ws-houzzat",
      expires: new Date(NOW.getTime() - 1000),
    },
    tokenPresented: true,
    nextPath: "/search?city=Niagara&utm_campaign=property_alert",
    now: NOW,
  });
  assert.equal(expiredPublic.consume, false);
  assert.equal(expiredPublic.go, "destination");

  const expiredAccount = emailAccessClick({
    sessionUserId: null,
    requestWorkspaceId: "ws-houzzat",
    token: {
      userId: "user-a",
      workspaceId: "ws-houzzat",
      expires: new Date(NOW.getTime() - 1000),
    },
    tokenPresented: true,
    nextPath: "/owner?tab=report",
    now: NOW,
  });
  assert.equal(expiredAccount.consume, false);
  assert.equal(expiredAccount.go, "sign-in");

  const scanner = emailAccessClick({
    sessionUserId: null,
    requestWorkspaceId: "ws-houzzat",
    token: liveToken,
    tokenPresented: true,
    nextPath: listingNext,
    now: NOW,
  });
  assert.equal(scanner.consume, false);
  assert.equal(scanner.go, "confirm");

  const wrongTenant = emailAccessClick({
    sessionUserId: null,
    requestWorkspaceId: "ws-houzzat",
    token: {
      userId: "user-a",
      workspaceId: "ws-octane",
      expires: new Date(NOW.getTime() + HOUR),
    },
    tokenPresented: true,
    nextPath: "/account",
    now: NOW,
  });
  assert.equal(wrongTenant.consume, false);
  assert.equal(wrongTenant.go, "sign-in");

  const houzzat = emailAccessIdentifier({
    workspaceId: "ws-houzzat",
    userId: "user-a",
    purpose: "signin",
    pendingPhoneE164: null,
  });
  const otherTenant = interpretEmailAccessRow({
    identifier: houzzat,
    expires: new Date(NOW.getTime() + HOUR),
    now: NOW,
    requestWorkspaceId: "ws-octane",
    role: "BUYER",
    disabledAt: null,
  });
  assert.equal(otherTenant.ok, false);
  if (!otherTenant.ok) assert.equal(otherTenant.reason, "tenant");
  assert.equal(parseEmailAccessIdentifier(houzzat)?.workspaceId, "ws-houzzat");

  const withPassword = decideEmailAccessRequest({
    account: account(),
    submittedPhoneE164: "+14165550100",
    outstandingSignInTokens: 0,
  });
  const withoutPassword = decideEmailAccessRequest({
    account: account({ phoneE164: null }),
    submittedPhoneE164: "+14165550111",
    outstandingSignInTokens: 0,
  });
  assert.equal(withPassword.action, "send");
  assert.equal(withoutPassword.action, "send");

  const mismatch = decideEmailAccessRequest({
    account: account({ phoneE164: "+14165550100" }),
    submittedPhoneE164: "+14165550999",
    outstandingSignInTokens: 0,
  });
  assert.equal(mismatch.action, "ignore");

  const staff = decideEmailAccessRequest({
    account: account({ role: "AGENT" }),
    submittedPhoneE164: "+14165550100",
    outstandingSignInTokens: 0,
  });
  assert.equal(staff.action, "ignore");
  const admin = decideEmailAccessRequest({
    account: account({ role: "ADMIN" }),
    submittedPhoneE164: "+14165550100",
    outstandingSignInTokens: 0,
  });
  assert.equal(admin.action, "ignore");

  const raw = generateEmailAccessToken();
  assert.equal(isEmailAccessTokenShape(raw), true);
  assert.notEqual(hashEmailAccessToken(raw), raw);
  const start = buildEmailAccessStartUrl(
    "https://highoctaneniagara.ca",
    raw,
    "/listing/10-fixture-lane-niagara/X1?utm_campaign=property_alert",
  );
  const startUrl = new URL(start);
  assert.equal(startUrl.origin, "https://highoctaneniagara.ca");
  assert.equal(startUrl.pathname, "/api/auth/email-access/start");
  assert.equal(startUrl.searchParams.get("token"), raw);
  assert.equal(startUrl.searchParams.get("utm_campaign"), null);
  assert.match(
    startUrl.searchParams.get("next") ?? "",
    /^\/listing\/10-fixture-lane-niagara\/X1\?utm_campaign=property_alert$/,
  );
  assert.equal(
    customerDestinationPath(
      "https://re-max-realty.houzzatpro.com/owner?utm_campaign=property_alert",
    ),
    "/owner?utm_campaign=property_alert",
  );
  assert.equal(
    customerDestinationPath("https://evil.example/listing/1"),
    "/listing/1",
  );

  assert.equal(safeInternalCallbackUrl("https://evil.example/account"), "/");
  assert.equal(safeInternalCallbackUrl("//evil.example"), "/");
  assert.equal(welcomeAccessPath({ buyer: true, seller: false }), "/account");
  assert.equal(welcomeAccessPath({ buyer: false, seller: true }), "/owner");

  const logged = redactEmailAccessSecrets(
    `https://highoctaneniagara.ca/api/auth/email-access/start?token=${raw}&next=%2Faccount`,
  );
  assert.equal(logged.includes(raw), false);
  assert.match(logged, /token=redacted/);

  assert.equal(
    decideEmailAccessRequest({
      account: null,
      submittedPhoneE164: "+14165550100",
      outstandingSignInTokens: 0,
    }).action,
    "ignore",
  );
  assert.equal(
    decideEmailAccessRequest({
      account: account(),
      submittedPhoneE164: "+14165550100",
      outstandingSignInTokens: EMAIL_ACCESS_SIGNIN_LIMIT,
    }).action,
    "ignore",
  );

  const form = readFileSync("src/components/auth/SignInForm.tsx", "utf8");
  assert.match(form, /Email Address/);
  assert.match(form, /Mobile Number/);
  assert.match(form, /Continue/);
  assert.match(form, /Use password instead/);
  assert.match(form, /signIn\("credentials"/);
  const staffForm = readFileSync(
    "src/components/auth/HouzzatProSignInForm.tsx",
    "utf8",
  );
  assert.match(staffForm, /Password/);
  assert.equal(staffForm.includes("email-access"), false);

  const startRoute = readFileSync(
    "src/app/api/auth/email-access/start/route.ts",
    "utf8",
  );
  assert.equal(startRoute.includes("consumeEmailAccessToken"), false);
  assert.equal(startRoute.includes("console."), false);
  assert.equal(startRoute.includes('searchParams.set("token"'), false);
  const confirm = readFileSync(
    "src/components/auth/EmailAccessConfirm.tsx",
    "utf8",
  );
  assert.equal(confirm.includes("useEffect"), false);
  assert.match(confirm, /method: "POST"/);
  assert.match(confirm, /isPublicEmailDestination/);

  const offer = readFileSync(
    "src/components/auth/OptionalPhoneOtpOffer.tsx",
    "utf8",
  );
  assert.equal(offer.includes("/api/auth/phone-otp/skip"), false);
  assert.match(offer, /Skip OTP/);
  assert.equal(offer.includes("sendSms"), false);

  const requestRoute = readFileSync(
    "src/app/api/auth/email-access/request/route.ts",
    "utf8",
  );
  assert.equal(requestRoute.includes("user.create"), false);
  assert.equal(requestRoute.includes("prisma.user.create"), false);

  const accessFiles = [
    "src/lib/auth/email-access.ts",
    "src/lib/auth/email-access-policy.ts",
    "src/app/api/auth/email-access/redeem/route.ts",
  ];
  for (const file of accessFiles) {
    const source = readFileSync(file, "utf8");
    assert.equal(source.includes("sendSms"), false);
    assert.equal(source.includes("scheduleCustomerIntroductionSms"), false);
  }

  const middleware = readFileSync("src/middleware.ts", "utf8");
  assert.equal(middleware.includes('pathname.startsWith("/listing")'), false);
  const mlsGate = readFileSync("src/lib/proptx/mls-gate.ts", "utf8");
  assert.equal(mlsGate.includes("email-access"), false);

  const welcomeSend = readFileSync(
    "src/lib/agent/advanced-lead-welcome-send.ts",
    "utf8",
  );
  assert.match(welcomeSend, /welcomeAccessPath/);
  assert.match(welcomeSend, /sealCustomerEmailHref/);
  assert.equal(welcomeSend.includes("scheduleCustomerIntroductionSms"), false);

  console.log("smart-email-login-selftest: ok");
}

main();
