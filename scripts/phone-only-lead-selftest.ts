/**
 * Phone-only manual lead rules that do not need a database.
 * Run: node --import tsx scripts/phone-only-lead-selftest.ts
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  advisoryLockKeys,
  matchWorkspaceLeadDuplicates,
} from "../src/lib/agent/advanced-lead-duplicates";
import {
  LEAD_CONTACT_ATTESTATION,
  parseAdvancedLeadRequest,
} from "../src/lib/agent/advanced-lead-request";
import { prospectEmailLabel, prospectPhoneLabel } from "../src/lib/agent/lead-prospect";

const attestation = {
  confirmed: true as const,
  statement: LEAD_CONTACT_ATTESTATION,
};

function request(extra: Record<string, unknown>) {
  return parseAdvancedLeadRequest({
    name: "Casey",
    attestation,
    profiles: { buyer: true, seller: false },
    ...extra,
  });
}

const phoneOnly = request({ phone: "(519) 555 - 0100" });
assert.equal(phoneOnly.ok, true);
if (phoneOnly.ok) assert.equal(phoneOnly.value.email, undefined);

const emailOnly = request({ email: "Casey@Example.com" });
assert.equal(emailOnly.ok, true);
if (emailOnly.ok) assert.equal(emailOnly.value.email, "Casey@Example.com");

const both = request({ email: "casey@example.com", phone: "5195550100" });
assert.equal(both.ok, true);

const neither = request({});
assert.equal(neither.ok, false);
if (!neither.ok) {
  assert.match(neither.message, /email address or phone number/i);
}

const badEmail = request({ email: "not-an-email", phone: "" });
assert.equal(badEmail.ok, false);
if (!badEmail.ok) assert.match(badEmail.message, /valid email/i);

const blankName = parseAdvancedLeadRequest({
  name: "   ",
  phone: "5195550100",
  attestation,
});
assert.equal(blankName.ok, false);

const nullEmailIsNotAMatch = matchWorkspaceLeadDuplicates({
  email: null,
  phoneE164: "+15195550100",
  rows: [
    {
      leadId: "other",
      assignedAgentId: "agent-b",
      email: null,
      phoneE164: "+14165550100",
    },
  ],
});
assert.equal(nullEmailIsNotAMatch.length, 0);

const phoneMatch = matchWorkspaceLeadDuplicates({
  email: null,
  phoneE164: "+15195550100",
  rows: [
    {
      leadId: "lead-1",
      assignedAgentId: "agent-a",
      email: null,
      phoneE164: "+15195550100",
    },
  ],
});
assert.equal(phoneMatch.length, 1);
assert.equal(phoneMatch[0]?.field, "phone");

const emailMatch = matchWorkspaceLeadDuplicates({
  email: "casey@example.com",
  phoneE164: null,
  rows: [
    {
      leadId: "lead-2",
      assignedAgentId: null,
      email: "casey@example.com",
      phoneE164: null,
    },
  ],
});
assert.equal(emailMatch[0]?.field, "email");

assert.deepEqual(advisoryLockKeys("ws", null, "+15195550100"), ["ws:p:+15195550100"]);
assert.deepEqual(advisoryLockKeys("ws", "casey@example.com", null), [
  "ws:e:casey@example.com",
]);

assert.equal(
  prospectEmailLabel({
    prospectEmail: null,
    prospectEmailVerificationOverride: null,
    prospectEmailVerificationOverrideAt: null,
    prospectEmailVerificationOverrideValue: null,
  }),
  undefined,
);
assert.equal(
  prospectPhoneLabel({
    prospectPhone: "(519) 555 - 0100",
    prospectPhoneVerificationOverride: null,
    prospectPhoneVerificationOverrideAt: null,
    prospectPhoneVerificationOverrideValue: null,
  }),
  "Unverified",
);

const creator = readFileSync("src/lib/agent/create-phone-only-lead.ts", "utf8");
assert.equal(creator.includes("user.create"), false);
assert.equal(creator.includes("password:"), false);
assert.equal(creator.includes("emailAlertsEnabled"), false);
assert.equal(creator.includes("caslConsentAt"), false);
assert.equal(creator.includes("prospectPhoneE164"), true);
assert.equal(creator.includes("customerId: null"), true);
assert.match(creator, /does not attach it/);

const welcome = readFileSync("src/lib/agent/advanced-lead-welcome-send.ts", "utf8");
assert.match(welcome, /if \(!input\.email\.trim\(\)/);

const native = readFileSync("apps/pro-mobile/src/components/AddLeadSheet.tsx", "utf8");
assert.equal(native.includes("Phone-only leads are not supported"), false);
assert.match(native, /optional with a phone number/);

console.log("phone-only-lead-selftest: ok");
