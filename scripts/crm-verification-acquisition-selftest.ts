/**
 * Focused checks for verification tags, acquisition labels, and claim safety.
 * Does not create leads.
 */
import assert from "node:assert/strict";
import { emailAddressChangeVerificationPatch } from "../src/lib/auth/verify-email-nudge";
import { formatPhoneDisplay } from "../src/lib/phone/format";
import { buildCanonicalCustomerPatch } from "../src/lib/agent/lead-info-change";
import { canClaimVisitor } from "../src/lib/analytics/claim-visitor-activity";
import { readFileSync } from "node:fs";
import {
  decideAgentEmailVerification,
  decideAgentPhoneVerification,
  emailVerificationNeedsHistory,
  emailVerificationTag,
  evidenceByLeadId,
  historicalEmailEvidence,
  phoneVerificationTag,
  verificationIndicator,
  verificationTagPalette,
  type ContactVerificationStatus,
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

function testListAndDetailShareOneLabel() {
  const now = new Date("2026-12-11T15:00:00.000Z");
  const verified = {
    email: "bidhan@example.com",
    emailVerifiedAt: now,
    emailSystemVerifiedAt: null,
    method: null,
  };
  const rows = [
    {
      leadId: "lead-system",
      type: "email_system_verified",
      body: "Email Verified by the System",
      userId: null,
      meta: { source: "email_open", channel: "email" },
    },
    {
      leadId: "lead-agent",
      type: "contact_verify",
      body: "Account set to Verified Unlocked by agent",
      userId: "agent-1",
      meta: { channel: "email", verified: true },
    },
  ];
  const evidence = evidenceByLeadId(rows);
  assert.equal(
    emailVerificationTag({ ...verified, evidence: evidence.get("lead-system") ?? null }),
    "System Verified",
  );
  assert.equal(
    emailVerificationTag({ ...verified, evidence: evidence.get("lead-agent") ?? null }),
    "Agent Verified",
  );
  assert.equal(
    emailVerificationTag({ ...verified, evidence: null }),
    "Verified",
    "historical generic verification is not upgraded",
  );
  assert.equal(evidence.get("lead-system"), "system");
  assert.equal(evidence.get("other-tenant-lead"), undefined);
  assert.equal(
    emailVerificationNeedsHistory({ ...verified, method: "SYSTEM", emailSystemVerifiedAt: now }),
    false,
  );
  assert.equal(emailVerificationNeedsHistory({ ...verified, override: "AGENT" }), false);

  const states: ContactVerificationStatus[] = [
    "OTP Verified",
    "System Verified",
    "Agent Verified",
    "Verified",
    "Unverified",
    "Agent Unverified",
    "Invalid",
  ];
  for (const status of states) {
    assert.equal(verificationIndicator(status) === "check" || verificationIndicator(status) === "warn" || verificationIndicator(status) === "cross", true);
    assert.ok(verificationTagPalette(false)[status].foreground);
    assert.ok(verificationTagPalette(true)[status].background);
    assert.notEqual(
      verificationTagPalette(false)[status].foreground,
      verificationTagPalette(true)[status].foreground,
    );
  }
  assert.equal(verificationTagPalette(false)["System Verified"].foreground, "#345F9C");
  assert.equal(verificationTagPalette(false).Verified.foreground, "#28754D");
  assert.equal(verificationTagPalette(false).Unverified.foreground, "#777D84");
  assert.equal(verificationTagPalette(false).Invalid.foreground, "#BC3541");

  const list = readFileSync("src/app/api/mobile/v2/leads/route.ts", "utf8");
  const detail = readFileSync("src/app/api/mobile/v2/leads/[leadId]/route.ts", "utf8");
  const desk = readFileSync("src/app/(agent)/agent/leads/page.tsx", "utf8");
  assert.match(list, /resolveEmailVerificationLabels/);
  assert.match(desk, /resolveEmailVerificationLabels/);
  assert.match(detail, /resolveEmailVerificationLabel/);
  assert.doesNotMatch(list, /emailVerificationTag\(/);
  assert.doesNotMatch(desk, /emailVerificationTag\(/);
}

function testHistoricalEvidenceBelongsToCurrentEmail() {
  const current = "current@example.com";
  const openRow = {
    leadId: "lead",
    type: "contact_verify",
    body: "Email Verified by the System",
    userId: null,
    meta: {
      source: "email_open",
      channel: "email",
      verified: true,
      emailLogId: "log-current",
    },
  };
  const bound = evidenceByLeadId([openRow], {
    emailByLeadId: new Map([["lead", current]]),
    emailByLogId: new Map([["log-current", "Current@Example.com"]]),
  });
  assert.equal(bound.get("lead"), "system");
  assert.equal(
    emailVerificationTag({
      email: current,
      emailVerifiedAt: now,
      emailSystemVerifiedAt: null,
      method: null,
      evidence: bound.get("lead") ?? null,
    }),
    "System Verified",
  );

  const replaced = evidenceByLeadId([openRow], {
    emailByLeadId: new Map([["lead", "replacement@example.com"]]),
    emailByLogId: new Map([["log-current", current]]),
  });
  assert.equal(replaced.get("lead"), null);
  assert.equal(
    emailVerificationTag({
      email: "replacement@example.com",
      emailVerifiedAt: now,
      emailSystemVerifiedAt: null,
      method: null,
      evidence: replaced.get("lead") ?? null,
    }),
    "Verified",
    "a replacement address is not upgraded by older system proof",
  );

  const unbound = evidenceByLeadId(
    [
      {
        ...openRow,
        meta: { source: "email_open", channel: "email", verified: true },
      },
    ],
    { emailByLeadId: new Map([["lead", current]]) },
  );
  assert.equal(unbound.get("lead"), null);

  assert.equal(
    historicalEmailEvidence(
      [
        {
          type: "email_system_verified",
          meta: { email: "old@example.com", method: "SYSTEM" },
        },
      ],
      current,
    ),
    null,
  );
  assert.equal(
    historicalEmailEvidence(
      [
        {
          type: "email_system_verified",
          meta: { email: "Current@Example.com", method: "SYSTEM" },
        },
      ],
      current,
    ),
    "system",
  );

  const cleared = emailAddressChangeVerificationPatch(now);
  assert.equal(
    emailVerificationNeedsHistory({
      email: "replacement@example.com",
      emailVerifiedAt: cleared.emailVerified,
      emailSystemVerifiedAt: cleared.emailSystemVerifiedAt,
      method: cleared.emailVerificationMethod,
    }),
    false,
  );
  assert.equal(
    emailVerificationTag({
      email: "a@example.com",
      emailVerifiedAt: now,
      emailSystemVerifiedAt: null,
      method: null,
      evidence: "system",
      override: "AGENT",
      overrideAt: now,
      overrideValue: "a@example.com",
    }),
    "Agent Verified",
  );
  assert.equal(
    emailVerificationTag({
      email: "a@example.com",
      emailVerifiedAt: null,
      emailSystemVerifiedAt: now,
      method: "SYSTEM",
    }),
    "System Verified",
    "account lock does not erase a system-verified contact",
  );

  assert.equal(formatPhoneDisplay("6472214949"), "(647) 221 - 4949");
  assert.equal(formatPhoneDisplay("+16472214949"), "(647) 221 - 4949");
  assert.equal(formatPhoneDisplay("+442071234567"), "+442071234567");
  const telInput = readFileSync("src/components/ui/input.tsx", "utf8");
  assert.match(telInput, /type === "tel"/);
  assert.doesNotMatch(telInput, /type === "password"/);

  const resolver = readFileSync("src/lib/crm/resolve-email-verification.ts", "utf8");
  assert.equal((resolver.match(/\.findMany\(/g) ?? []).length, 2);
  assert.match(resolver, /leadId: \{ in: leadIds \}/);
  assert.match(resolver, /id: \{ in: logIds \}/);
  const shortlist = readFileSync("src/lib/agent/send-shortlist-email.ts", "utf8");
  assert.ok(
    shortlist.indexOf("EMAIL_SUPPRESSED") < shortlist.indexOf("shortlist_emailed"),
  );
  assert.match(shortlist, /crmOptionalEmailDenied/);
  assert.match(shortlist, /verifyLeadAccess/);
  const share = readFileSync(
    "src/lib/conversations/agent-conversation-listing-share.ts",
    "utf8",
  );
  assert.match(share, /LISTING_FORBIDDEN/);
  assert.match(share, /reason: "FORBIDDEN"/);
  assert.match(share, /tx\.message\.create/);
  const send = readFileSync("src/lib/email/client-send.ts", "utf8");
  assert.match(send, /evaluateOptionalEmailSuppression/);
  assert.match(send, /logClientEmail/);
}

testVerificationTags();
testListAndDetailShareOneLabel();
testHistoricalEvidenceBelongsToCurrentEmail();
testQualificationEmailStatusDoesNotClaimDelivery();
testAgentDoesNotDowngradeSystemOrOtp();
testContactChangeClearsOnlyThatChannel();
testAcquisition();
testQualificationDoesNotInvent();
testClaimIsolation();
console.log("crm-verification-acquisition-selftest: ok");
