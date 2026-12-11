/**
 * Global unsubscribe moves the Unsubscribed pipeline even when the flag was
 * already off. Category-only changes do not. Reconciliation stays idempotent.
 * Run: pnpm exec tsx scripts/unsubscribe-pipeline-sync-selftest.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { leadActivityDisplayTitle } from "../src/lib/agent/activity-display";
import { decideUnsubscribedPipeline } from "../src/lib/crm/unsubscribe-lead";
import { classifyEmailKind } from "../src/lib/communications/classification";

const root = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(join(root, "..", rel), "utf8");

const offAt = new Date("2026-01-02T00:00:00.000Z");
const later = new Date("2026-02-01T00:00:00.000Z");

assert.deepEqual(
  decideUnsubscribedPipeline({
    status: "NEW_LEAD",
    statusChangedAt: offAt,
    emailAlertsEnabled: false,
    suppressionAt: null,
    lastOffAt: null,
    lastOnAt: null,
  }).action,
  "move",
);

assert.equal(
  decideUnsubscribedPipeline({
    status: "NURTURE",
    statusChangedAt: offAt,
    emailAlertsEnabled: true,
    suppressionAt: null,
    lastOffAt: null,
    lastOnAt: null,
  }).action,
  "not_eligible",
);

assert.equal(
  decideUnsubscribedPipeline({
    status: "UNSUBSCRIBED",
    statusChangedAt: offAt,
    emailAlertsEnabled: false,
    suppressionAt: offAt,
    lastOffAt: offAt,
    lastOnAt: null,
  }).action,
  "already_unsubscribed",
);

assert.equal(
  decideUnsubscribedPipeline({
    status: "ATTEMPTED_CONTACT",
    statusChangedAt: later,
    emailAlertsEnabled: false,
    suppressionAt: offAt,
    lastOffAt: offAt,
    lastOnAt: null,
  }).action,
  "preserve_later_transition",
);

assert.equal(
  decideUnsubscribedPipeline({
    status: "NEW_LEAD",
    statusChangedAt: later,
    emailAlertsEnabled: true,
    suppressionAt: offAt,
    lastOffAt: offAt,
    lastOnAt: later,
  }).action,
  "ambiguous",
);

const moved = decideUnsubscribedPipeline({
  status: "NEW_LEAD",
  statusChangedAt: offAt,
  emailAlertsEnabled: false,
  suppressionAt: offAt,
  lastOffAt: offAt,
  lastOnAt: null,
});
assert.equal(moved.action, "move");
if (moved.action === "move") {
  assert.equal(moved.unsubscribedAt?.toISOString(), offAt.toISOString());
  assert.equal(moved.previousStatus, "NEW_LEAD");
}

assert.equal(
  leadActivityDisplayTitle({
    type: "unsubscribe",
    body: "Lead unsubscribed from optional email. Previous pipeline: NEW_LEAD.",
    meta: { source: "customer" },
  }),
  "Customer-initiated unsubscribe",
);
assert.equal(
  leadActivityDisplayTitle({
    type: "unsubscribe",
    body: "Agent unsubscribed the lead from optional email.",
    meta: { source: "agent" },
  }),
  "Agent-initiated unsubscribe",
);
assert.equal(
  leadActivityDisplayTitle({
    type: "unsubscribe",
    body: "Reconciled into Unsubscribed from an existing global unsubscribe. Original unsubscribe date was not recorded.",
    meta: { source: "reconciliation" },
  }),
  "Historical unsubscribe reconciliation",
);
assert.equal(
  leadActivityDisplayTitle({
    type: "contact_updated_by_customer",
    body: "Customer re-enabled email alerts",
    meta: { action: "global_optional_email_on" },
  }),
  "Authorized resubscription",
);

const commands = read("src/lib/communications/preference-commands.ts");
const categoryStart = commands.indexOf("export async function setCategoryEmailPreference");
const categoryEnd = commands.indexOf("export async function setGlobalOptionalEmailPreference");
assert.ok(categoryStart >= 0 && categoryEnd > categoryStart);
const categoryFn = commands.slice(categoryStart, categoryEnd);
assert.equal(categoryFn.includes("onGlobalOptionalEmailSuppressed"), false);
assert.equal(categoryFn.includes("moveLeadsToUnsubscribed"), false);
assert.ok(commands.includes("if (!result.nextEnabled && ctx.onGlobalOptionalEmailSuppressed)"));
assert.ok(commands.includes("previousEnabled !== result.nextEnabled"));

const prismaCtx = read("src/lib/communications/prisma-preference-context.ts");
assert.ok(prismaCtx.includes("onGlobalOptionalEmailSuppressed"));
assert.ok(prismaCtx.includes("moveLeadsToUnsubscribed"));

const send = read("src/lib/email/client-send.ts");
assert.ok(send.includes("evaluateOptionalEmailSuppression"));
assert.ok(send.includes("lookup_failed"));
assert.ok(send.includes("suppression_gate_error"));
const digest = read("src/lib/email/digests/buyer.ts");
assert.ok(digest.includes("emailAlertsEnabled: true"));
assert.ok(digest.includes('loadCategoryEmailEnabled(userId, "buyer_digest")'));
assert.equal(classifyEmailKind("saved_search_digest").class, "alert");
assert.equal(classifyEmailKind("saved_search_digest").category, "buyer_digest");
assert.equal(classifyEmailKind("password_reset").class, "transactional");
assert.equal(classifyEmailKind("property_update").category, "property_watch");

const reconcile = read("src/lib/crm/unsubscribe-lead.ts");
assert.ok(reconcile.includes("reconcile-unsubscribe:"));
assert.equal(reconcile.includes("sendAndLogClientEmail"), false);
assert.equal(reconcile.includes("sendRenderedEmail"), false);

console.log("unsubscribe pipeline sync selftest ok");
