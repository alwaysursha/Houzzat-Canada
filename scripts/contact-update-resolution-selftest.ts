/**
 * Contact-update requests clear only after a later verification of that value.
 * Run: pnpm exec tsx scripts/contact-update-resolution-selftest.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  decideEmailUpdateResolution,
  decidePhoneUpdateResolution,
  newestSystemEvidenceAt,
  sameWorkspace,
} from "../src/lib/agent/contact-update-resolution";

const requested = new Date("2026-12-11T15:00:00.000Z");
const earlier = new Date("2026-12-11T14:00:00.000Z");
const later = new Date("2026-12-11T16:00:00.000Z");

function testPhone() {
  const invalid = decidePhoneUpdateResolution({
    requestedAt: requested,
    phone: "(647) 221 - 4949",
    phoneOtpVerifiedAt: null,
    phoneVerifiedAt: null,
    override: "INVALID",
    overrideAt: later,
    overrideValue: "6472214949",
  });
  assert.equal(invalid.resolve, false);
  if (!invalid.resolve) assert.equal(invalid.reason, "not_verified");

  const agent = decidePhoneUpdateResolution({
    requestedAt: requested,
    phone: "(647) 221 - 4949",
    phoneOtpVerifiedAt: null,
    phoneVerifiedAt: null,
    override: "AGENT",
    overrideAt: later,
    overrideValue: "6472214949",
  });
  assert.equal(agent.resolve, true);
  if (agent.resolve) {
    assert.equal(agent.method, "AGENT");
    assert.equal(agent.verifiedAt.toISOString(), later.toISOString());
  }

  const otp = decidePhoneUpdateResolution({
    requestedAt: requested,
    phone: "(647) 221 - 4949",
    phoneOtpVerifiedAt: later,
    phoneVerifiedAt: null,
    override: "INVALID",
    overrideAt: requested,
    overrideValue: "6472214949",
    otpPhone: "+16472214949",
  });
  assert.equal(otp.resolve, true);
  if (otp.resolve) assert.equal(otp.method, "OTP");

  const oldOtp = decidePhoneUpdateResolution({
    requestedAt: requested,
    phone: "(647) 221 - 4949",
    phoneOtpVerifiedAt: earlier,
    phoneVerifiedAt: null,
    otpPhone: "6472214949",
  });
  assert.equal(oldOtp.resolve, false);
  if (!oldOtp.resolve) assert.equal(oldOtp.reason, "evidence_predates_request");

  const otherPhone = decidePhoneUpdateResolution({
    requestedAt: requested,
    phone: "(647) 221 - 4949",
    phoneOtpVerifiedAt: later,
    phoneVerifiedAt: null,
    otpPhone: "+14165550100",
  });
  assert.equal(otherPhone.resolve, false);
  if (!otherPhone.resolve) assert.equal(otherPhone.reason, "value_mismatch");

  const previousAgent = decidePhoneUpdateResolution({
    requestedAt: requested,
    phone: "(647) 221 - 4949",
    phoneOtpVerifiedAt: null,
    phoneVerifiedAt: null,
    override: "AGENT",
    overrideAt: later,
    overrideValue: "4165550100",
  });
  assert.equal(previousAgent.resolve, false);
  if (!previousAgent.resolve) assert.equal(previousAgent.reason, "not_verified");

  const unverified = decidePhoneUpdateResolution({
    requestedAt: requested,
    phone: "(647) 221 - 4949",
    phoneOtpVerifiedAt: null,
    phoneVerifiedAt: null,
    override: "AGENT_UNVERIFIED",
    overrideAt: later,
    overrideValue: "6472214949",
  });
  assert.equal(unverified.resolve, false);

  assert.equal(
    decidePhoneUpdateResolution({
      requestedAt: null,
      phone: "(647) 221 - 4949",
      phoneOtpVerifiedAt: later,
      phoneVerifiedAt: null,
    }).resolve,
    false,
  );
}

function testEmail() {
  const system = decideEmailUpdateResolution({
    requestedAt: requested,
    email: "buyer@example.com",
    emailVerifiedAt: later,
    emailSystemVerifiedAt: later,
    method: "SYSTEM",
    override: "INVALID",
    overrideAt: requested,
    overrideValue: "buyer@example.com",
    verifiedEmail: "Buyer@Example.com",
  });
  assert.equal(system.resolve, true);
  if (system.resolve) assert.equal(system.method, "SYSTEM");

  const oldSystem = decideEmailUpdateResolution({
    requestedAt: requested,
    email: "buyer@example.com",
    emailVerifiedAt: earlier,
    emailSystemVerifiedAt: earlier,
    method: "SYSTEM",
  });
  assert.equal(oldSystem.resolve, false);
  if (!oldSystem.resolve) {
    assert.equal(oldSystem.reason, "evidence_predates_request");
  }

  const agent = decideEmailUpdateResolution({
    requestedAt: requested,
    email: "buyer@example.com",
    emailVerifiedAt: null,
    emailSystemVerifiedAt: null,
    method: null,
    override: "AGENT",
    overrideAt: later,
    overrideValue: "buyer@example.com",
  });
  assert.equal(agent.resolve, true);
  if (agent.resolve) assert.equal(agent.method, "AGENT");

  const otherEmail = decideEmailUpdateResolution({
    requestedAt: requested,
    email: "buyer@example.com",
    emailVerifiedAt: later,
    emailSystemVerifiedAt: later,
    method: "SYSTEM",
    verifiedEmail: "old@example.com",
  });
  assert.equal(otherEmail.resolve, false);
  if (!otherEmail.resolve) assert.equal(otherEmail.reason, "value_mismatch");

  const generic = decideEmailUpdateResolution({
    requestedAt: requested,
    email: "buyer@example.com",
    emailVerifiedAt: later,
    emailSystemVerifiedAt: null,
    method: null,
  });
  assert.equal(generic.resolve, false);
  if (!generic.resolve) assert.equal(generic.reason, "not_verified");

  const history = decideEmailUpdateResolution({
    requestedAt: requested,
    email: "buyer@example.com",
    emailVerifiedAt: later,
    emailSystemVerifiedAt: null,
    method: null,
    evidence: "system",
    evidenceAt: later,
    evidenceMatchesCurrent: true,
  });
  assert.equal(history.resolve, true);

  const oldHistory = decideEmailUpdateResolution({
    requestedAt: requested,
    email: "buyer@example.com",
    emailVerifiedAt: later,
    emailSystemVerifiedAt: null,
    method: null,
    evidence: "system",
    evidenceAt: earlier,
    evidenceMatchesCurrent: true,
  });
  assert.equal(oldHistory.resolve, false);

  const phoneStillPending = decidePhoneUpdateResolution({
    requestedAt: requested,
    phone: "(647) 221 - 4949",
    phoneOtpVerifiedAt: null,
    phoneVerifiedAt: null,
    override: "INVALID",
    overrideAt: requested,
    overrideValue: "6472214949",
  });
  assert.equal(phoneStillPending.resolve, false);
  assert.equal(agent.resolve, true);
}

function testEvidenceAndTenant() {
  const at = newestSystemEvidenceAt(
    [
      {
        createdAt: earlier,
        type: "contact_verify",
        body: "Email Verified by the System",
        meta: { source: "email_open", toEmail: "old@example.com" },
      },
      {
        createdAt: later,
        type: "contact_verify",
        body: "Email Verified by the System",
        meta: { source: "email_open", toEmail: "buyer@example.com" },
      },
    ],
    "buyer@example.com",
  );
  assert.equal(at?.toISOString(), later.toISOString());
  assert.equal(
    newestSystemEvidenceAt(
      [
        {
          createdAt: later,
          type: "contact_verify",
          body: "Email Verified by the System",
          meta: { source: "email_open", emailLogId: "log-old" },
        },
      ],
      "buyer@example.com",
      new Map([["log-old", "old@example.com"]]),
    ),
    null,
  );
  assert.equal(sameWorkspace("ws-a", "ws-a"), true);
  assert.equal(sameWorkspace("ws-a", "ws-b"), false);
  assert.equal(sameWorkspace(null, "ws-a"), false);
}

function testCallSitesLeaveHistoryAndMailAlone() {
  const resolver = readFileSync(
    "src/lib/agent/contact-update-request.ts",
    "utf8",
  );
  const resolveStart = resolver.indexOf(
    "export async function resolveStoredContactUpdateRequest",
  );
  const resolveBody = resolver.slice(resolveStart);
  assert.equal(resolveBody.includes("scheduleCustomerContactRequestNotice"), false);
  assert.equal(resolveBody.includes("leadActivity"), false);
  assert.equal(resolveBody.includes("phoneUpdateRequestedAt: null"), true);
  assert.equal(resolveBody.includes("emailUpdateRequestedAt: null"), true);

  const override = readFileSync(
    "src/lib/crm/apply-verification-override.ts",
    "utf8",
  );
  assert.ok(override.includes("resolveStoredContactUpdateRequest"));
  assert.ok(override.includes("requestCustomerContactUpdate"));
  assert.ok(override.includes('type: "verification_override"'));
  assert.equal(override.includes("leadActivity.delete"), false);

  const verify = readFileSync("src/app/api/auth/phone-otp/verify/route.ts", "utf8");
  assert.ok(
    verify.indexOf("if (!result.ok)") <
      verify.lastIndexOf("resolveStoredContactUpdateRequest"),
  );
  const open = readFileSync("src/lib/auth/email-open-verification.ts", "utf8");
  assert.ok(open.includes('result === "verified"'));
  const reconcile = readFileSync(
    "src/lib/agent/reconcile-contact-update-requests.ts",
    "utf8",
  );
  assert.equal(reconcile.includes("scheduleCustomerContactRequestNotice"), false);
  assert.equal(reconcile.includes("leadActivity.delete"), false);
  assert.ok(reconcile.includes("sameWorkspace"));
}

testPhone();
testEmail();
testEvidenceAndTenant();
testCallSitesLeaveHistoryAndMailAlone();
console.log("contact-update-resolution-selftest: ok");
