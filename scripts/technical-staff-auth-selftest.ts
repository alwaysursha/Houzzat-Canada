/**
 * Technical Staff authentication regression selftest.
 * Synthetic fixtures only. Does not create accounts or touch production records.
 * Run: pnpm technical-staff-auth:selftest
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import { assertActiveMasterAdminOperator } from "../src/lib/platform/auth/require-platform-operator";
import {
  authorizeTechnicalStaffCredentials,
  type TechnicalStaffCredentialRecord,
} from "../src/lib/technical-support/credentials";
import {
  TECHNICAL_STAFF_PORTAL_PATH,
  TECHNICAL_STAFF_PROVIDER_ID,
  TECHNICAL_STAFF_SIGN_IN_PATH,
} from "../src/lib/technical-support/credentials-constants";
import {
  classifyTechnicalMutation,
  grantAllowsAction,
  staffMayAccessWorkspace,
} from "../src/lib/technical-support/policy";
import { verifyTotp, currentTotp } from "../src/lib/technical-support/crypto";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

const STAFF_EMAIL = "tech.staff@example.test";
const STAFF_PASSWORD = "correct-horse-battery";
const TENANT_HOST = "houzzat.com";
const PLATFORM_HOST = "app.houzzatpro.com";

async function hashedPassword() {
  return bcrypt.hash(STAFF_PASSWORD, 4);
}

function staffRecord(
  overrides: Partial<TechnicalStaffCredentialRecord> & {
    user?: Partial<TechnicalStaffCredentialRecord["user"]>;
  } = {},
  passwordHash: string,
): TechnicalStaffCredentialRecord {
  return {
    id: "staff_1",
    status: overrides.status ?? "ACTIVE",
    user: {
      id: "user_tech_1",
      email: STAFF_EMAIL,
      name: "Tech Staff",
      image: null,
      role: "BUYER",
      isBuyer: false,
      isSeller: false,
      activeMode: "BUYER",
      password: passwordHash,
      disabledAt: null,
      workspaceId: null,
      ...overrides.user,
    },
  };
}

async function testValidAndInvalidCredentials() {
  const passwordHash = await hashedPassword();
  const record = staffRecord({}, passwordHash);
  const deps = {
    findStaffByEmail: async (email: string) =>
      email === STAFF_EMAIL ? record : null,
  };

  const accepted = await authorizeTechnicalStaffCredentials({
    email: "Tech.Staff@Example.Test",
    password: STAFF_PASSWORD,
    hostname: PLATFORM_HOST,
    deps,
  });
  assert.equal(accepted?.id, "user_tech_1");
  assert.equal(accepted?.workspaceId, null);

  const badPassword = await authorizeTechnicalStaffCredentials({
    email: STAFF_EMAIL,
    password: "wrong-password",
    hostname: PLATFORM_HOST,
    deps,
  });
  assert.equal(badPassword, null);

  const unknown = await authorizeTechnicalStaffCredentials({
    email: "missing@example.test",
    password: STAFF_PASSWORD,
    hostname: PLATFORM_HOST,
    deps,
  });
  assert.equal(unknown, null);
}

async function testDisabledStaffRejected() {
  const passwordHash = await hashedPassword();
  const disabledStaff = await authorizeTechnicalStaffCredentials({
    email: STAFF_EMAIL,
    password: STAFF_PASSWORD,
    hostname: PLATFORM_HOST,
    deps: {
      findStaffByEmail: async () =>
        staffRecord({ status: "DISABLED" }, passwordHash),
    },
  });
  assert.equal(disabledStaff, null);

  const disabledUser = await authorizeTechnicalStaffCredentials({
    email: STAFF_EMAIL,
    password: STAFF_PASSWORD,
    hostname: PLATFORM_HOST,
    deps: {
      findStaffByEmail: async () =>
        staffRecord(
          { user: { disabledAt: new Date("2027-01-01T00:00:00.000Z") } },
          passwordHash,
        ),
    },
  });
  assert.equal(disabledUser, null);
}

async function testTenantHostRejected() {
  const passwordHash = await hashedPassword();
  const staffAuth = read("src/lib/technical-support/staff-auth.ts");
  assert.match(staffAuth, /isHouzzatProAppBootstrapHost/);
  assert.match(staffAuth, /isHouzzatVercelTestHost/);

  const rejected = await authorizeTechnicalStaffCredentials({
    email: STAFF_EMAIL,
    password: STAFF_PASSWORD,
    hostname: TENANT_HOST,
    deps: {
      findStaffByEmail: async () => staffRecord({}, passwordHash),
    },
  });
  assert.equal(rejected, null);
}

async function testDuplicateEmailsAcrossIdentityTypes() {
  const passwordHash = await hashedPassword();
  const tenantOnlyLookup = await authorizeTechnicalStaffCredentials({
    email: STAFF_EMAIL,
    password: STAFF_PASSWORD,
    hostname: PLATFORM_HOST,
    deps: {
      // Tenant BUYER/AGENT identities share the email but are workspace-bound.
      // The dedicated lookup only returns a null-workspace TechnicalStaff row.
      findStaffByEmail: async () => null,
    },
  });
  assert.equal(tenantOnlyLookup, null);

  const workspaceBoundStaff = await authorizeTechnicalStaffCredentials({
    email: STAFF_EMAIL,
    password: STAFF_PASSWORD,
    hostname: PLATFORM_HOST,
    deps: {
      findStaffByEmail: async () =>
        staffRecord({ user: { workspaceId: "ws_tenant" } }, passwordHash),
    },
  });
  assert.equal(workspaceBoundStaff, null);

  const credentialsSource = read("src/lib/technical-support/credentials.ts");
  assert.match(credentialsSource, /workspaceId: null/);
  assert.match(credentialsSource, /prisma\.technicalStaff\.findFirst/);
  assert.doesNotMatch(credentialsSource, /platformOperator/);
  assert.doesNotMatch(credentialsSource, /workspaceMember/);
}

function testMfaRequiredBeforeTenantSupport() {
  const sessionRoute = read("src/app/api/technical/session/route.ts");
  assert.match(sessionRoute, /requireTechnicalStaffWithMfa/);
  assert.doesNotMatch(sessionRoute, /requireTechnicalStaff\(/);

  const staffAuth = read("src/lib/technical-support/staff-auth.ts");
  assert.match(staffAuth, /MFA enrollment required/);
  assert.match(staffAuth, /MFA verification required/);

  const secret = "aabbccddeeff00112233445566778899aabbccdd";
  const now = Date.parse("2027-01-01T00:00:00.000Z");
  const token = currentTotp(secret, now);
  assert.equal(verifyTotp(secret, token, now), true);
  assert.equal(verifyTotp(secret, "000000", now), false);

  const portal = read("src/app/(marketing)/pro/technical/page.tsx");
  assert.match(portal, /readVerifiedMfaStaffId/);
}

function testUnauthorizedWorkspaceRejected() {
  assert.equal(
    staffMayAccessWorkspace({
      staffStatus: "ACTIVE",
      accessScope: "SELECTED",
      selectedWorkspaceIds: ["ws_allowed"],
      workspaceId: "ws_other",
      globalDisabled: false,
      workspaceDisabled: false,
    }),
    false,
  );
  assert.equal(
    staffMayAccessWorkspace({
      staffStatus: "ACTIVE",
      accessScope: "SELECTED",
      selectedWorkspaceIds: [],
      workspaceId: "ws_allowed",
      globalDisabled: false,
      workspaceDisabled: false,
    }),
    false,
  );
  assert.equal(
    staffMayAccessWorkspace({
      staffStatus: "DISABLED",
      accessScope: "SELECTED",
      selectedWorkspaceIds: ["ws_allowed"],
      workspaceId: "ws_allowed",
      globalDisabled: false,
      workspaceDisabled: false,
    }),
    false,
  );
  assert.equal(
    staffMayAccessWorkspace({
      staffStatus: "ACTIVE",
      accessScope: "ALL_CURRENT_AND_FUTURE",
      selectedWorkspaceIds: [],
      workspaceId: "ws_allowed",
      globalDisabled: true,
      workspaceDisabled: false,
    }),
    false,
  );

  const sessionRoute = read("src/app/api/technical/session/route.ts");
  assert.match(sessionRoute, /Workspace is not authorized/);
}

function testReadOnlyEnforcement() {
  assert.equal(
    classifyTechnicalMutation({
      method: "POST",
      pathname: "/api/agent/presence",
    }).kind,
    "deny",
  );
  assert.equal(
    classifyTechnicalMutation({
      method: "POST",
      pathname: "/api/platform/v1/technical-access",
    }).kind,
    "deny",
  );
  assert.equal(
    grantAllowsAction({
      grants: [],
      action: "EDIT_LEAD",
      now: new Date("2027-01-01T12:00:00.000Z"),
    }),
    false,
  );
  assert.equal(
    grantAllowsAction({
      grants: [
        {
          action: "EDIT_LEAD",
          expiresAt: new Date("2027-01-01T13:00:00.000Z"),
          revokedAt: null,
        },
      ],
      action: "EDIT_LEAD",
      now: new Date("2027-01-01T12:00:00.000Z"),
    }),
    true,
  );

  const agent = read("src/lib/agent.ts");
  assert.match(agent, /isWorkspaceMember: !support/);
  assert.match(agent, /canManageWorkspace: support \? false/);
}

function testMasterAdminPrivilegeDenial() {
  assert.throws(() =>
    assertActiveMasterAdminOperator(null, STAFF_EMAIL),
  );
  const platformAuth = read("src/lib/platform/auth/require-platform-operator.ts");
  assert.match(platformAuth, /MASTER_ADMIN/);
  assert.doesNotMatch(platformAuth, /TechnicalStaff/);

  const credentialsAuth = read("src/lib/auth.ts");
  assert.match(credentialsAuth, /platformOperator\.findUnique/);
  assert.match(credentialsAuth, /TECHNICAL_STAFF_PROVIDER_ID/);
  assert.match(
    credentialsAuth,
    /account\?\.provider === TECHNICAL_STAFF_PROVIDER_ID/,
  );

  const createStaff = read("src/lib/technical-support/admin.ts");
  assert.match(createStaff, /role: "BUYER"/);
  assert.match(createStaff, /workspaceId: null/);
  assert.doesNotMatch(createStaff, /platformOperator\.create/);
  assert.doesNotMatch(createStaff, /workspaceMember\.create/);
}

function testDedicatedSignInRoutingAndSideEffects() {
  assert.equal(TECHNICAL_STAFF_PROVIDER_ID, "technical-staff");
  assert.equal(TECHNICAL_STAFF_SIGN_IN_PATH, "/pro/technical/sign-in");
  assert.equal(TECHNICAL_STAFF_PORTAL_PATH, "/pro/technical");

  const signInPage = read("src/app/(marketing)/pro/sign-in/page.tsx");
  assert.match(signInPage, /TECHNICAL_STAFF_SIGN_IN_PATH/);

  const dedicated = read("src/app/(marketing)/pro/technical/sign-in/page.tsx");
  assert.match(dedicated, /isTechnicalStaffAuthHost/);
  assert.match(dedicated, /TechnicalStaffSignInForm/);

  const form = read("src/components/technical-support/TechnicalStaffSignInForm.tsx");
  assert.match(form, /TECHNICAL_STAFF_PROVIDER_ID/);
  assert.doesNotMatch(form, /from "@\/lib\/technical-support\/credentials"/);

  const middleware = read("src/middleware.ts");
  assert.match(middleware, /\/pro\/technical\/sign-in/);

  const authSource = read("src/lib/auth.ts");
  assert.match(authSource, /userIsTechnicalStaff/);
  assert.match(authSource, /if \(!technicalStaff\)/);
  assert.match(authSource, /scheduleNotifyCustomerCameOnlineFromSignIn/);

  const activity = read("src/lib/analytics/record-activity.ts");
  assert.match(activity, /hasTechnicalSupportCookie/);

  const tenantAuth = read("src/lib/tenancy/tenant-auth-boundary.ts");
  assert.doesNotMatch(tenantAuth, /TechnicalStaff/);
  assert.doesNotMatch(tenantAuth, /technical-staff/);
}

async function main() {
  await testValidAndInvalidCredentials();
  await testDisabledStaffRejected();
  await testTenantHostRejected();
  await testDuplicateEmailsAcrossIdentityTypes();
  testMfaRequiredBeforeTenantSupport();
  testUnauthorizedWorkspaceRejected();
  testReadOnlyEnforcement();
  testMasterAdminPrivilegeDenial();
  testDedicatedSignInRoutingAndSideEffects();
  console.log("technical-staff-auth:selftest OK");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
