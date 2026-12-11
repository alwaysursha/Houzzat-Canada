import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  activityChipLabel,
  activityKindLabel,
  activityListingMls,
  contactUpdatePendingCopy,
  listEngagementCounts,
  localCalendarDayKey,
  verificationIndicator,
} from "../src/lib/crm-native";

const root = path.resolve(import.meta.dirname, "..");
const launchpad = fs.readFileSync(path.join(root, "src/screens/LaunchpadScreen.tsx"), "utf8");
assert.match(launchpad, /Quick Modules/);
assert.match(launchpad, /Appointments/);
assert.match(launchpad, /Engagements/);
assert.match(launchpad, /Actions/);
assert.match(launchpad, /LaunchpadDeskSections/);
assert.equal(launchpad.includes("AgentServicesComingSoonBanner"), false);

assert.equal(activityKindLabel("PAGE_VIEW"), "Website visit");
assert.equal(activityKindLabel("LISTING_VIEW"), null);
assert.equal(
  activityChipLabel("LISTING_VIEW", "First property viewed · W123"),
  "First property viewed",
);
assert.equal(
  activityChipLabel("QUALIFICATION_COMPLETED", "Owns a home\nQualification email was not sent."),
  "Qualification Questions Completed",
);
assert.equal(
  activityChipLabel(
    "unsubscribe",
    "Lead unsubscribed from optional email. Previous pipeline: NEW_LEAD.",
  ),
  "Customer-initiated unsubscribe",
);
assert.equal(
  activityChipLabel("unsubscribe", "Agent unsubscribed the lead from optional email."),
  "Agent-initiated unsubscribe",
);
assert.equal(
  activityChipLabel(
    "unsubscribe",
    "Reconciled into Unsubscribed from an existing global unsubscribe.",
  ),
  "Historical unsubscribe reconciliation",
);
assert.equal(
  activityChipLabel("contact_updated_by_customer", "Customer re-enabled email alerts"),
  "Authorized resubscription",
);
assert.equal(activityListingMls("PAGE_VIEW", "W123"), null);
assert.equal(activityListingMls("LISTING_VIEW", "W123"), "W123");
assert.equal(activityListingMls("LISTING_VIEW", "  "), null);
assert.equal(activityChipLabel("PHONE_OTP_VERIFIED", null), "Cell Number OTP Verified");
assert.equal(activityChipLabel("EMAIL_SYSTEM_VERIFIED", null), "Email System Verified");
assert.equal(
  localCalendarDayKey("2026-12-11T03:30:00.000Z"),
  new Date("2026-12-11T03:30:00.000Z").toDateString(),
);

const pending = contactUpdatePendingCopy("phone", "2026-12-11T15:00:00.000Z");
assert.match(pending, /Contact update requested/);
assert.match(pending, /cell number/);
assert.equal(pending.toLowerCase().includes("delivered"), false);

assert.deepEqual(
  listEngagementCounts({ engagement: { views: 0, saved: 2, fav: 0, inq: 1 } }),
  { views: 0, saved: 2, fav: 0, inq: 1 },
);
assert.equal(verificationIndicator("OTP Verified"), "check");
assert.equal(verificationIndicator("Agent Unverified"), "warn");
assert.equal(verificationIndicator("Invalid"), "cross");

const detail = fs.readFileSync(path.join(root, "src/screens/LeadDetailScreen.tsx"), "utf8");
assert.equal(detail.includes("ContactPencilIcon"), false);
assert.match(detail, /UNSUBSCRIBED/);
assert.match(detail, /Original Source/);
assert.match(detail, /Registration Property/);
assert.match(detail, /Not Recorded/);
assert.match(detail, /LeadAccountVerifyMenu/);

const lockMenu = fs.readFileSync(
  path.join(root, "src/components/LeadAccountVerifyMenu.tsx"),
  "utf8",
);
assert.match(lockMenu, /verified_unlocked/);
assert.match(lockMenu, /unverified_locked/);
assert.match(lockMenu, /VerifiedBadge/);
assert.match(lockMenu, /#6B9FD4/);
assert.match(lockMenu, /UnlockIcon/);
assert.match(lockMenu, /LockIcon/);
assert.equal(lockMenu.includes("ShieldFrame"), false);
assert.equal(detail.includes("contactValueEditable"), false);
assert.match(detail, /contactInline/);
assert.match(detail, /PropertyDetailModal/);
assert.match(detail, /activityListingMls/);

const access = fs.readFileSync(path.join(root, "src/lib/account-access.ts"), "utf8");
assert.match(access, /Verified Unlocked/);
assert.match(access, /Unverified Locked/);
