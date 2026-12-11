/**
 * Focused checks for verification tags, acquisition labels, and claim safety.
 * Does not create leads.
 */
import assert from "node:assert/strict";
import { emailAddressChangeVerificationPatch } from "../src/lib/auth/verify-email-nudge";
import { buildCanonicalCustomerPatch } from "../src/lib/agent/lead-info-change";
import { canClaimVisitor } from "../src/lib/analytics/claim-visitor-activity";
import {
  decideAgentEmailVerification,
  decideAgentPhoneVerification,
  emailVerificationTag,
  historicalEmailEvidence,
  phoneVerificationTag,
  verificationIndicator,
} from "../src/lib/crm/contact-verification";
import {
  qualificationBodyWithEmailStatus,
  qualificationEmailStatusLine,
} from "../src/lib/crm/qualification-notify-status";
import {
  classifyAcquisition,
  formatQualificationSummary,
  preserveFirstTouch,
  presentLeadAcquisition,
} from "../src/lib/crm/lead-acquisition";

const now = new Date("2026-12-11T15:00:00.000Z");

function testVerificationTags() {
  assert.equal(
    phoneVerificationTag({
      phone: "(647) 555-0100",
      phoneOtpVerifiedAt: now,
      phoneVerifiedAt: null,
    }),
    "OTP Verified",
  );
  assert.equal(
    phoneVerificationTag({
      phone: "(647) 555-0100",
      phoneOtpVerifiedAt: now,
      phoneVerifiedAt: now,
    }),
    "OTP Verified",
  );
  assert.equal(
    phoneVerificationTag({
      phone: "(647) 555-0100",
      phoneOtpVerifiedAt: null,
      phoneVerifiedAt: now,
    }),
    "Agent Verified",
  );
  assert.equal(
    phoneVerificationTag({
      phone: "(647) 555-0100",
      phoneOtpVerifiedAt: null,
      phoneVerifiedAt: null,
    }),
    "Unverified",
  );
  assert.equal(
    phoneVerificationTag({
      phone: "  ",
      phoneOtpVerifiedAt: now,
      phoneVerifiedAt: now,
    }),
    "Unverified",
  );
  assert.equal(
    emailVerificationTag({
      email: "a@example.com",
      emailVerifiedAt: now,
      emailSystemVerifiedAt: now,
      method: "SYSTEM",
    }),
    "System Verified",
  );
  assert.equal(
    emailVerificationTag({
      email: "a@example.com",
      emailVerifiedAt: null,
      emailSystemVerifiedAt: now,
      method: "SYSTEM",
    }),
    "System Verified",
  );
  assert.equal(
    emailVerificationTag({
      email: "a@example.com",
      emailVerifiedAt: now,
      emailSystemVerifiedAt: null,
      method: "AGENT",
    }),
    "Agent Verified",
  );
  assert.equal(
    emailVerificationTag({
      email: "",
      emailVerifiedAt: now,
      emailSystemVerifiedAt: now,
      method: "SYSTEM",
    }),
    "Unverified",
  );
  assert.equal(
    emailVerificationTag({
      email: "a@example.com",
      emailVerifiedAt: null,
      emailSystemVerifiedAt: null,
      method: null,
    }),
    "Unverified",
  );
  assert.equal(
    emailVerificationTag({
      email: "a@example.com",
      emailVerifiedAt: now,
      emailSystemVerifiedAt: null,
      method: null,
    }),
    "Verified",
  );
  assert.equal(
    emailVerificationTag({
      email: "a@example.com",
      emailVerifiedAt: now,
      emailSystemVerifiedAt: null,
      method: null,
      evidence: historicalEmailEvidence([
        {
          type: "contact_verify",
          body: "Email Verified by the System",
          userId: null,
          meta: { source: "email_open", channel: "email", verified: true },
        },
      ]),
    }),
    "System Verified",
  );
  assert.equal(
    emailVerificationTag({
      email: "a@example.com",
      emailVerifiedAt: now,
      emailSystemVerifiedAt: null,
      method: null,
      evidence: historicalEmailEvidence([
        {
          type: "contact_verify",
          body: "Account set to Verified Unlocked by agent",
          userId: "agent-1",
          meta: { channel: "email", verified: true },
        },
      ]),
    }),
    "Agent Verified",
  );
  assert.equal(
    historicalEmailEvidence([
      {
        type: "email_agent_verified",
        userId: "agent-1",
        meta: { channel: "email" },
      },
      {
        type: "email_system_verified",
        userId: null,
        meta: { method: "SYSTEM" },
      },
    ]),
    "system",
  );
  assert.equal(
    phoneVerificationTag({
      phone: "(647) 555-0100",
      phoneOtpVerifiedAt: now,
      phoneVerifiedAt: null,
      override: "AGENT_UNVERIFIED",
      overrideAt: new Date("2026-12-11T16:00:00.000Z"),
      overrideValue: "6475550100",
    }),
    "Agent Unverified",
  );
  assert.equal(
    phoneVerificationTag({
      phone: "(647) 555-0100",
      phoneOtpVerifiedAt: new Date("2026-12-11T17:00:00.000Z"),
      phoneVerifiedAt: null,
      override: "INVALID",
      overrideAt: new Date("2026-12-11T16:00:00.000Z"),
      overrideValue: "6475550100",
    }),
    "OTP Verified",
  );
  assert.equal(
    emailVerificationTag({
      email: "A@Example.com",
      emailVerifiedAt: now,
      emailSystemVerifiedAt: now,
      method: "SYSTEM",
      override: "INVALID",
      overrideAt: new Date("2026-12-11T16:00:00.000Z"),
      overrideValue: "a@example.com",
    }),
    "Invalid",
  );
  assert.equal(verificationIndicator("OTP Verified"), "check");
  assert.equal(verificationIndicator("Agent Unverified"), "warn");
  assert.equal(verificationIndicator("Invalid"), "cross");
}

function testQualificationEmailStatusDoesNotClaimDelivery() {
  const line = qualificationEmailStatusLine("submitted_to_provider");
  assert.equal(line.includes("Delivery is not confirmed."), true);
  assert.equal(/delivered/i.test(line), false);
  const once = qualificationBodyWithEmailStatus(
    "Qualification Questions Completed\nOwns a home",
    "submitted_to_provider",
  );
  const twice = qualificationBodyWithEmailStatus(once, "submitted_to_provider");
  assert.equal(once, twice);
  assert.equal(once.includes("Owns a home"), true);
  const failed = qualificationBodyWithEmailStatus(once, "failed");
  assert.equal(failed.includes("Owns a home"), true);
  assert.equal(failed.includes("submitted to the email provider"), false);
}

function testAgentDoesNotDowngradeSystemOrOtp() {
  const confirm = decideAgentEmailVerification({
    verified: true,
    now,
    agentId: "agent-1",
    emailVerified: now,
    emailSystemVerifiedAt: now,
    method: "SYSTEM",
    verifiedByUserId: null,
  });
  assert.equal(confirm.action, "confirm_system");
  if (confirm.action === "confirm_system") {
    assert.equal(confirm.data.emailVerified, now);
    assert.equal("emailVerificationMethod" in confirm.data, false);
  }
  const lock = decideAgentEmailVerification({
    verified: false,
    now,
    agentId: "agent-1",
    emailVerified: now,
    emailSystemVerifiedAt: now,
    method: "SYSTEM",
    verifiedByUserId: null,
  });
  assert.equal(lock.action, "lock");
  if (lock.action === "lock") {
    assert.equal(lock.data.emailVerified, null);
    assert.equal(lock.data.emailVerificationMethod, "SYSTEM");
  }
  const phone = decideAgentPhoneVerification({
    verified: false,
    now,
    agentId: "agent-1",
    phoneVerifiedAt: now,
    verifiedByUserId: "agent-1",
  });
  assert.equal(phone.action, "clear");
  if (phone.action === "clear") {
    assert.equal("phoneOtpVerifiedAt" in phone.data, false);
  }
  const repeat = decideAgentPhoneVerification({
    verified: true,
    now,
    agentId: "agent-1",
    phoneVerifiedAt: now,
    verifiedByUserId: "agent-1",
  });
  assert.equal(repeat.action, "noop");
}

function testContactChangeClearsOnlyThatChannel() {
  const emailPatch = emailAddressChangeVerificationPatch(now);
  assert.equal(emailPatch.emailVerified, null);
  assert.equal(emailPatch.emailSystemVerifiedAt, null);
  assert.equal(emailPatch.emailVerificationMethod, null);
  assert.equal(emailPatch.emailVerificationOverride, null);
  assert.equal("phoneVerificationOverride" in emailPatch, false);
  const phonePatch = buildCanonicalCustomerPatch(
    {
      id: "user",
      name: "A",
      email: "a@example.com",
      phone: "(416) 555-0100",
      phoneE164: "+14165550100",
      homeAddress: null,
    },
    { phone: "647-555-0199" },
  );
  assert.equal(phonePatch.data.phoneOtpVerifiedAt, null);
  assert.equal(phonePatch.data.phoneVerifiedAt, null);
  assert.equal(phonePatch.data.phoneVerificationOverride, null);
  assert.equal(phonePatch.data.emailVerified, undefined);
  assert.equal(phonePatch.data.emailVerificationOverride, undefined);
}

function testAcquisition() {
  assert.deepEqual(
    classifyAcquisition({ utmSource: "google", utmMedium: "organic" }),
    { source: "Google Search", channel: "Organic Search", campaign: null },
  );
  assert.equal(
    classifyAcquisition({ gclid: "abc", utmMedium: "cpc" }).source,
    "Google Ads",
  );
  assert.equal(
    classifyAcquisition({ gclid: "abc", utmMedium: "cpc" }).channel,
    "Paid Search",
  );
  assert.equal(
    classifyAcquisition({ gclid: "abc", utmMedium: "display" }).channel,
    "Display",
  );
  assert.equal(
    classifyAcquisition({ referrer: "https://www.bing.com/search?q=homes" }).source,
    "Bing Search",
  );
  assert.equal(classifyAcquisition({ msclkid: "ms" }).source, "Microsoft Ads");
  assert.equal(
    classifyAcquisition({ referrer: "https://search.yahoo.com/search" }).source,
    "Yahoo Search",
  );
  assert.equal(
    classifyAcquisition({ utmSource: "facebook" }).channel,
    "Unknown",
  );
  assert.equal(
    classifyAcquisition({ utmSource: "facebook", utmMedium: "paid-social" }).channel,
    "Paid Social",
  );
  const first = preserveFirstTouch(
    { utmSource: "google", utmMedium: "organic" },
    {},
  );
  assert.equal(classifyAcquisition(first ?? {}).source, "Google Search");
  const upgraded = preserveFirstTouch(
    {},
    { utmSource: "google", utmMedium: "cpc" },
  );
  assert.equal(classifyAcquisition(upgraded ?? {}).source, "Google Ads");
  const missing = presentLeadAcquisition({
    recorded: false,
    first: null,
    latest: null,
    firstVisit: null,
    registeredAt: now.toISOString(),
    registrationPage: null,
    registrationProperty: null,
  });
  assert.equal(missing.originalSource, "Unknown");
  assert.equal(missing.channel, "Unknown");
  assert.equal(missing.firstVisit, null);
}

function testQualificationDoesNotInvent() {
  assert.equal(
    formatQualificationSummary({
      ownsHome: null,
      mortgageFinancing: null,
      purchaseTimeframe: null,
      cities: [],
      propertyTypes: [],
      minPrice: null,
      maxPrice: null,
      minBeds: null,
    }),
    null,
  );
  assert.equal(
    formatQualificationSummary({
      ownsHome: true,
      mortgageFinancing: null,
      purchaseTimeframe: "0_3_MONTHS",
      cities: ["Mississauga"],
      propertyTypes: [],
      minPrice: null,
      maxPrice: null,
      minBeds: null,
    }),
    "Owns a home\nTimeframe: 0_3_MONTHS\nCities: Mississauga",
  );
}

function testClaimIsolation() {
  assert.equal(canClaimVisitor(null, "user-a"), true);
  assert.equal(canClaimVisitor("user-a", "user-a"), true);
  assert.equal(canClaimVisitor("user-a", "user-b"), false);
}

testVerificationTags();
testQualificationEmailStatusDoesNotClaimDelivery();
testAgentDoesNotDowngradeSystemOrOtp();
testContactChangeClearsOnlyThatChannel();
testAcquisition();
testQualificationDoesNotInvent();
testClaimIsolation();
console.log("crm-verification-acquisition-selftest: ok");
