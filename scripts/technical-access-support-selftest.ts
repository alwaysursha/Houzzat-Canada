/**
 * Technical Access & Support security selftest.
 * Synthetic fixtures only. Does not touch production customer records.
 * Run: pnpm technical-access-support:selftest
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertActiveMasterAdminOperator } from "../src/lib/platform/auth/require-platform-operator";
import {
  classifyTechnicalMutation,
  grantAllowsAction,
  hostnameMatchesSession,
  sessionIsActive,
  staffMayAccessWorkspace,
} from "../src/lib/technical-support/policy";
import {
  currentTotp,
  hashToken,
  signValue,
  verifySignedValue,
  verifyTotp,
} from "../src/lib/technical-support/crypto";
import { sanitizeTechnicalNextPath } from "../src/lib/technical-support/staff-auth";
import {
  TechnicalAccessAdminError,
  assertWorkspaceIdsAreCurrent,
  authorizedWorkspaceIds,
  describeSavedTechnicalAccess,
  isBroadTechnicalAccess,
  parseTechnicalAccessScope,
  removedWorkspaceIds,
} from "../src/lib/technical-support/access";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

process.env.AUTH_SECRET = process.env.AUTH_SECRET || "technical-access-selftest-secret";

function testReadOnlyDefaultDeny() {
  assert.deepEqual(
    classifyTechnicalMutation({ method: "GET", pathname: "/api/agent/leads" }),
    { kind: "read" },
  );
  assert.equal(
    classifyTechnicalMutation({
      method: "POST",
      pathname: "/api/agent/leads/abc/conversation/read",
    }).kind,
    "deny",
  );
  assert.equal(
    classifyTechnicalMutation({
      method: "POST",
      pathname: "/api/agent/presence",
    }).kind,
    "deny",
  );
  assert.equal(
    classifyTechnicalMutation({
      method: "DELETE",
      pathname: "/api/agent/leads/abc",
    }).kind,
    "deny",
  );
  assert.equal(
    classifyTechnicalMutation({
      method: "POST",
      pathname: "/api/agent/workspace",
    }).kind,
    "grant",
  );
  assert.equal(
    classifyTechnicalMutation({
      method: "GET",
      pathname: "/api/agent/export",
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
}

function testGrantsAndSessions() {
  const now = new Date("2027-01-01T12:00:00.000Z");
  assert.equal(
    grantAllowsAction({
      grants: [],
      action: "EDIT_LEAD",
      now,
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
      now,
    }),
    true,
  );
  assert.equal(
    grantAllowsAction({
      grants: [
        {
          action: "EDIT_LEAD",
          expiresAt: new Date("2027-01-01T11:00:00.000Z"),
          revokedAt: null,
        },
      ],
      action: "EDIT_LEAD",
      now,
    }),
    false,
  );
  assert.equal(
    sessionIsActive({
      status: "ACTIVE",
      expiresAt: new Date("2027-01-01T13:00:00.000Z"),
      revokedAt: null,
      endedAt: null,
      now,
    }),
    true,
  );
  assert.equal(
    sessionIsActive({
      status: "REVOKED",
      expiresAt: new Date("2027-01-01T13:00:00.000Z"),
      revokedAt: now,
      endedAt: null,
      now,
    }),
    false,
  );
  assert.equal(
    hostnameMatchesSession({
      requestHostname: "tenant-a.example",
      sessionHostname: "tenant-b.example",
    }),
    false,
  );
  assert.equal(
    staffMayAccessWorkspace({
      staffStatus: "ACTIVE",
      accessScope: "SELECTED",
      selectedWorkspaceIds: ["ws_a"],
      workspaceId: "ws_b",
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
      workspaceId: "ws_future",
      globalDisabled: true,
      workspaceDisabled: false,
    }),
    false,
  );
}

function testMasterAdminUnchanged() {
  assert.throws(() =>
    assertActiveMasterAdminOperator(null, "tech@example.test"),
  );
  const ctx = assertActiveMasterAdminOperator(
    {
      id: "op_1",
      userId: "user_1",
      role: "MASTER_ADMIN",
      status: "ACTIVE",
    },
    "admin@example.test",
  );
  assert.equal(ctx.role, "MASTER_ADMIN");
}

function testCryptoAndHandoff() {
  const signed = signValue("session_1");
  assert.equal(verifySignedValue(signed), "session_1");
  assert.equal(verifySignedValue("session_1.tampered"), null);
  assert.notEqual(hashToken("abc"), "abc");
  const secret = "aabbccddeeff00112233445566778899aabbccdd";
  const token = currentTotp(secret, Date.parse("2027-01-01T00:00:00.000Z"));
  assert.equal(
    verifyTotp(secret, token, Date.parse("2027-01-01T00:00:00.000Z")),
    true,
  );
  assert.equal(sanitizeTechnicalNextPath("https://evil.test"), "/agent");
  assert.equal(sanitizeTechnicalNextPath("/agent/leads"), "/agent/leads");
}

function testWorkspaceAuthorization() {
  assert.equal(parseTechnicalAccessScope("SELECTED"), "SELECTED");
  assert.equal(
    parseTechnicalAccessScope("ALL_CURRENT_AND_FUTURE"),
    "ALL_CURRENT_AND_FUTURE",
  );
  assert.throws(
    () => parseTechnicalAccessScope("ALL_CURRENT"),
    TechnicalAccessAdminError,
  );

  assert.equal(
    staffMayAccessWorkspace({
      staffStatus: "ACTIVE",
      accessScope: "SELECTED",
      selectedWorkspaceIds: [],
      workspaceId: "ws_a",
      globalDisabled: false,
      workspaceDisabled: false,
    }),
    false,
  );
  assert.equal(
    staffMayAccessWorkspace({
      staffStatus: "ACTIVE",
      accessScope: "SELECTED",
      selectedWorkspaceIds: ["ws_a"],
      workspaceId: "ws_a",
      globalDisabled: false,
      workspaceDisabled: false,
    }),
    true,
  );
  assert.equal(
    staffMayAccessWorkspace({
      staffStatus: "ACTIVE",
      accessScope: "SELECTED",
      selectedWorkspaceIds: ["ws_a", "ws_b"],
      workspaceId: "ws_future",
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
      workspaceId: "ws_future",
      globalDisabled: false,
      workspaceDisabled: false,
    }),
    true,
  );
  assert.equal(
    staffMayAccessWorkspace({
      staffStatus: "ACTIVE",
      accessScope: "SELECTED",
      selectedWorkspaceIds: ["ws_a"],
      workspaceId: "ws_a",
      globalDisabled: false,
      workspaceDisabled: true,
    }),
    false,
  );
  assert.equal(
    staffMayAccessWorkspace({
      staffStatus: "ACTIVE",
      accessScope: "ALL_CURRENT_AND_FUTURE",
      selectedWorkspaceIds: [],
      workspaceId: "ws_a",
      globalDisabled: true,
      workspaceDisabled: false,
    }),
    false,
  );

  const currentWorkspaceIds = ["ws_a", "ws_b"];
  assert.deepEqual(
    authorizedWorkspaceIds({
      accessScope: "SELECTED",
      selectedWorkspaceIds: ["ws_a"],
      currentWorkspaceIds,
    }),
    ["ws_a"],
  );
  assert.deepEqual(
    removedWorkspaceIds(["ws_a", "ws_b"], ["ws_a"]),
    ["ws_b"],
  );
  assert.deepEqual(
    describeSavedTechnicalAccess({
      accessScope: "SELECTED",
      selectedWorkspaceIds: [],
      currentWorkspaceIds,
    }),
    { label: "No workspaces authorized", selectedCount: 0 },
  );
  assert.equal(
    isBroadTechnicalAccess({
      accessScope: "SELECTED",
      workspaceIds: ["ws_a", "ws_b"],
      currentWorkspaceIds,
    }),
    true,
  );
  assert.throws(
    () => assertWorkspaceIdsAreCurrent(["ws_missing"], currentWorkspaceIds),
    TechnicalAccessAdminError,
  );
}

function testSourceWiring() {
  const tenantAuth = read("src/lib/tenancy/tenant-auth-boundary.ts");
  assert.match(tenantAuth, /ACTIVE WorkspaceMember/);
  assert.doesNotMatch(tenantAuth, /TechnicalStaff/);

  const platformAuth = read("src/lib/platform/auth/require-platform-operator.ts");
  assert.match(platformAuth, /MASTER_ADMIN/);
  assert.doesNotMatch(platformAuth, /TechnicalStaff/);

  const agent = read("src/lib/agent.ts");
  assert.match(agent, /resolveTechnicalSupportSession/);
  assert.match(agent, /enforceTechnicalSupportRequest/);
  assert.match(agent, /isWorkspaceMember: !support/);

  const middleware = read("src/middleware.ts");
  assert.match(middleware, /hz_tech_support/);

  const activity = read("src/lib/analytics/record-activity.ts");
  assert.match(activity, /hasTechnicalSupportCookie/);

  const migration = read(
    "prisma/migrations/20270101160000_technical_access_support/migration.sql",
  );
  assert.match(migration, /disabled" BOOLEAN NOT NULL DEFAULT true/);
  assert.doesNotMatch(migration, /INSERT INTO "TechnicalStaff"/);

  const banner = read("src/components/technical-support/TechnicalSupportBanner.tsx");
  assert.match(banner, /Technical Support Mode/);

  const adminUi = read("src/components/platform/TechnicalAccessAdmin.tsx");
  assert.match(adminUi, /Selected workspaces only/);
  assert.match(adminUi, /All current workspaces/);
  assert.match(adminUi, /All current and future workspaces/);
  assert.match(adminUi, /Search workspaces/);
  assert.match(adminUi, /Save authorization/);
  assert.match(adminUi, /Clear all workspace access/);
  assert.match(adminUi, /confirmBroadAccess/);
  assert.doesNotMatch(adminUi, /All current and future tenants/);

  const route = read("src/app/api/platform/v1/technical-access/route.ts");
  assert.match(route, /runPlatformRouteWithOperator/);
  assert.match(route, /parseTechnicalAccessScope|accessScope: body\?\.accessScope/);
  assert.doesNotMatch(
    route,
    /body\?\.accessScope === "ALL_CURRENT_AND_FUTURE"\s*\?\s*"ALL_CURRENT_AND_FUTURE"\s*:\s*"SELECTED"/,
  );

  const adminLib = read("src/lib/technical-support/admin.ts");
  assert.match(adminLib, /\$transaction/);
  assert.match(adminLib, /technicalSupportHandoff\.updateMany/);
  assert.match(adminLib, /technicalPermissionGrant\.updateMany/);
  assert.match(adminLib, /technical_staff_access_updated/);
  assert.match(adminLib, /BROAD_ACCESS_CONFIRMATION_REQUIRED|confirmBroadAccess/);
  assert.match(adminLib, /accessScope: "SELECTED"/);

  const createStaff = read("src/lib/technical-support/admin.ts");
  assert.match(createStaff, /accessScope: "SELECTED"/);

  const dedicatedSignIn = read(
    "src/app/(marketing)/pro/technical/sign-in/page.tsx",
  );
  assert.match(dedicatedSignIn, /Technical Staff Login/);
  const authSource = read("src/lib/auth.ts");
  assert.match(authSource, /technicalStaffProvider/);
}

function main() {
  testReadOnlyDefaultDeny();
  testGrantsAndSessions();
  testMasterAdminUnchanged();
  testCryptoAndHandoff();
  testWorkspaceAuthorization();
  testSourceWiring();
  console.log("technical-access-support:selftest OK");
}

main();
