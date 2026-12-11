/**
 * Isolated web-session rules. No network and no cookies.
 *
 * Run: node --import tsx apps/pro-mobile/test/web-crm-session.test.ts
 */

import assert from "node:assert/strict";
import {
  WEB_SIGN_IN_URL,
  alignSession,
  alignmentHosts,
  loadDecision,
  moduleAllowed,
  pageHostKind,
  moduleStartUrl,
  parseSessionProbe,
  platformWorkspaceHost,
} from "../src/lib/web-crm-session";

const HOSTS = ["high-octane-real-estate.houzzatpro.com"];

function probe(raw: string) {
  const parsed = parseSessionProbe(raw);
  assert.ok(parsed);
  return parsed;
}

assert.equal(
  platformWorkspaceHost("high-octane-real-estate"),
  "high-octane-real-estate.houzzatpro.com",
);
assert.equal(platformWorkspaceHost("app"), null);
assert.equal(platformWorkspaceHost("www"), null);
assert.equal(platformWorkspaceHost("../admin"), null);

assert.deepEqual(
  alignmentHosts({
    slug: "high-octane-real-estate",
    publicOrigin: "https://houzzat.com",
  }),
  HOSTS,
);
assert.deepEqual(
  alignmentHosts({
    slug: "high-octane-real-estate",
    publicOrigin: "https://high-octane-real-estate.houzzatpro.com",
  }),
  HOSTS,
);

assert.equal(moduleStartUrl("leads", HOSTS), `https://${HOSTS[0]}/agent/leads`);
assert.equal(
  moduleStartUrl("leads", HOSTS, "/agent/leads/cmwuz67tl000508jnt0q40k2x"),
  `https://${HOSTS[0]}/agent/leads/cmwuz67tl000508jnt0q40k2x`,
);
assert.equal(
  moduleStartUrl("leads", HOSTS, "/admin"),
  `https://${HOSTS[0]}/agent/leads`,
);
assert.equal(
  moduleStartUrl("leads", HOSTS, "/agent/leads/../admin"),
  `https://${HOSTS[0]}/agent/leads`,
);
assert.equal(
  moduleStartUrl("leads", HOSTS, "https://evil.example/agent/leads/1"),
  `https://${HOSTS[0]}/agent/leads`,
);
assert.equal(
  moduleStartUrl("leads", HOSTS, "/agent/leads?online=1"),
  `https://${HOSTS[0]}/agent/leads?online=1`,
);
assert.equal(
  moduleStartUrl("leads", HOSTS, "/agent/leads?online=1&view=mine"),
  `https://${HOSTS[0]}/agent/leads?online=1&view=mine`,
);
assert.equal(
  moduleStartUrl("leads", HOSTS, "/agent/leads?online=1&view=all"),
  `https://${HOSTS[0]}/agent/leads`,
);
assert.equal(
  moduleStartUrl("leads", HOSTS, "/agent/leads?pipeline=NEW_LEAD"),
  `https://${HOSTS[0]}/agent/leads`,
);
assert.equal(moduleStartUrl("overview", []), null);
assert.equal(moduleAllowed("visitors", "AGENT"), false);
assert.equal(moduleAllowed("visitors", "OWNER"), true);
assert.equal(moduleAllowed("leads", "AGENT"), true);

const matched = probe(
  JSON.stringify({
    type: "houzzat-session",
    email: "agent@example.com",
    userId: "user-1",
    workspaceId: "ws-1",
  }),
);
assert.equal(
  alignSession({
    probe: matched,
    nativeEmail: "Agent@example.com",
    nativeUserId: "user-1",
    nativeWorkspaceId: "ws-1",
    pageUrl: `https://${HOSTS[0]}/agent/leads`,
    alignmentHosts: HOSTS,
  }),
  "match",
);
assert.equal(
  alignSession({
    probe: matched,
    nativeEmail: "agent@example.com",
    nativeUserId: "user-1",
    nativeWorkspaceId: "ws-1",
    pageUrl: WEB_SIGN_IN_URL,
    alignmentHosts: HOSTS,
  }),
  "pending",
);
assert.equal(
  alignSession({
    probe: { ...matched, email: "other@example.com" },
    nativeEmail: "agent@example.com",
    nativeUserId: "user-1",
    nativeWorkspaceId: "ws-1",
    pageUrl: `https://${HOSTS[0]}/agent/leads`,
    alignmentHosts: HOSTS,
  }),
  "mismatch",
);
assert.equal(
  alignSession({
    probe: { ...matched, workspaceId: "ws-2" },
    nativeEmail: "agent@example.com",
    nativeUserId: "user-1",
    nativeWorkspaceId: "ws-1",
    pageUrl: `https://${HOSTS[0]}/agent/leads`,
    alignmentHosts: HOSTS,
  }),
  "mismatch",
);
assert.equal(
  alignSession({
    probe: { ...matched, userId: "user-2" },
    nativeEmail: "agent@example.com",
    nativeUserId: "user-1",
    nativeWorkspaceId: "ws-1",
    pageUrl: `https://${HOSTS[0]}/agent/leads`,
    alignmentHosts: HOSTS,
  }),
  "mismatch",
);
assert.equal(
  alignSession({
    probe: { email: "", userId: "", workspaceId: "" },
    nativeEmail: "agent@example.com",
    nativeUserId: "user-1",
    nativeWorkspaceId: "ws-1",
    pageUrl: WEB_SIGN_IN_URL,
    alignmentHosts: HOSTS,
  }),
  "unsigned",
);
assert.equal(
  alignSession({
    probe: matched,
    nativeEmail: "agent@example.com",
    nativeUserId: "user-1",
    nativeWorkspaceId: "ws-1",
    pageUrl: "https://other-brokerage.houzzatpro.com/agent/leads",
    alignmentHosts: HOSTS,
  }),
  "mismatch",
);

assert.equal(parseSessionProbe("not-json"), null);
assert.equal(
  parseSessionProbe(JSON.stringify({ type: "houzzat-session", email: "a", userId: "b" })),
  null,
);
assert.equal(
  parseSessionProbe(
    JSON.stringify({
      type: "houzzat-session",
      email: "a@b.com",
      userId: "id",
      workspaceId: "ws",
      cookie: "secret",
    }),
  )?.email,
  "a@b.com",
);

assert.equal(loadDecision("https://evil.example/phish", null), "external");
assert.equal(loadDecision("javascript:alert(1)", null), "block");
assert.equal(loadDecision("http://app.houzzatpro.com/pro/sign-in", null), "block");
assert.equal(loadDecision(WEB_SIGN_IN_URL, null), "allow");
assert.equal(loadDecision("https://accounts.google.com/o/oauth2", null), "allow");
assert.equal(
  loadDecision(`https://${HOSTS[0]}/agent/leads`, HOSTS),
  "allow",
);
assert.equal(
  loadDecision("https://houzzat.com/listing/1", HOSTS),
  "external",
);
assert.equal(
  loadDecision("https://other-brokerage.houzzatpro.com/agent/leads", HOSTS),
  "external",
);
assert.equal(pageHostKind(`https://${HOSTS[0]}/agent/leads`, HOSTS), "workspace");
assert.equal(pageHostKind(WEB_SIGN_IN_URL, HOSTS), "signin");
assert.equal(pageHostKind("https://accounts.google.com/o/oauth2", HOSTS), "signin");
assert.equal(pageHostKind("https://houzzat.com/", HOSTS), "other");

console.log("web-crm-session: ALL PASS");
