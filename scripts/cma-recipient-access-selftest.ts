/**
 * Isolated CMA recipient authorization checks.
 * Does not connect to a database or create leads.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderCmaEmail } from "../src/lib/email/templates.ts";
import { parseSubjectSnapshot } from "../src/lib/cma/schema.ts";
import {
  applyAgentSnapshotEdit,
  buildShareGrant,
  CMA_INVITATION_DAYS,
  evaluateCmaRecipientAccess,
  invitationExpiry,
  retainServerShareState,
  type CmaAccessViewer,
} from "../src/lib/cma/share-grant.ts";
import { VOW_VERSION } from "../src/lib/vow.ts";

const root = join(import.meta.dirname, "..");
const now = new Date("2026-12-15T18:00:00.000Z");
const expiresAt = invitationExpiry(now);

const subject = {
  version: 1 as const,
  mlsNumber: null,
  addressLine: "18 Example Crescent",
  unitNumber: null,
  city: "Toronto",
  community: null,
  postalCode: null,
  propertyType: "DETACHED",
  beds: 3,
  baths: 2,
  sqft: null,
  livingAreaRange: null,
  parkingSpaces: null,
  yearBuilt: null,
  taxes: null,
  maintenanceFee: null,
  listPrice: null,
  lat: 43.7,
  lng: -79.4,
};

const storedGrant = buildShareGrant({
  recipientUserId: "consumer-1",
  leadId: "lead-1",
  now,
});
const stored = parseSubjectSnapshot({ ...subject, shareGrant: storedGrant });
assert.ok(stored?.shareGrant);

const eligible: CmaAccessViewer = {
  id: "consumer-1",
  workspaceId: "workspace-1",
  role: "BUYER",
  emailVerified: now,
  vowAcceptedAt: now,
  vowVersion: VOW_VERSION,
};

function decide(viewer: CmaAccessViewer | null, extra?: {
  grant?: typeof storedGrant | null;
  revokedAt?: Date | null;
  workspaceId?: string;
  at?: Date;
}) {
  return evaluateCmaRecipientAccess({
    grant: extra && "grant" in extra ? extra.grant ?? null : storedGrant,
    revokedAt: extra?.revokedAt ?? null,
    reportWorkspaceId: extra?.workspaceId ?? "workspace-1",
    viewer,
    now: extra?.at ?? now,
  });
}

assert.equal(CMA_INVITATION_DAYS, 7);
assert.equal(expiresAt, new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString());
assert.equal(decide(eligible).ok, true);
assert.equal(decide(null, { grant: null }).ok, false);
assert.equal(decide(null, { grant: null }).ok === false && decide(null, { grant: null }).reason, "STANDALONE");
assert.equal(decide(null).reason, "UNAUTHENTICATED");
assert.equal(decide({ ...eligible, id: "someone-else" }).reason, "WRONG_RECIPIENT");
assert.equal(decide({ ...eligible, workspaceId: "other-workspace" }).reason, "WRONG_TENANT");
assert.equal(decide({ ...eligible, role: "AGENT" }).reason, "INELIGIBLE");
assert.equal(decide({ ...eligible, emailVerified: null }).reason, "EMAIL_UNVERIFIED");
assert.equal(decide({ ...eligible, vowAcceptedAt: null }).reason, "VOW_REQUIRED");
assert.equal(decide({ ...eligible, vowVersion: "2020-01-1" }).reason, "VOW_REQUIRED");
assert.equal(decide(eligible, { revokedAt: now }).reason, "REVOKED");
assert.equal(
  decide(eligible, { at: new Date(Date.parse(expiresAt) + 1000) }).reason,
  "EXPIRED",
);

const clientSwap = parseSubjectSnapshot({
  ...subject,
  shareGrant: buildShareGrant({
    recipientUserId: "intruder",
    leadId: "lead-1",
    now,
  }),
});
assert.ok(stored && clientSwap);
const kept = retainServerShareState(stored, clientSwap);
assert.equal(kept.shareGrant?.recipientUserId, "consumer-1");

const detached = applyAgentSnapshotEdit(stored, {
  recipientName: "Alex Client",
  leadChanged: true,
});
assert.equal(detached.shareGrant, undefined);
assert.equal(detached.recipientName, "Alex Client");

const renamed = applyAgentSnapshotEdit(stored, {
  recipientName: "Alex Client",
  leadChanged: false,
});
assert.equal(renamed.shareGrant?.recipientUserId, "consumer-1");

const invitation = renderCmaEmail({
  agentName: "Agent Example",
  tenantDisplayName: "Example Brokerage",
  subjectAddress: "18 Example Crescent",
  subjectCity: "Toronto",
  cmaUrl: "https://example.test/cma/token",
  recommendedListPrice: 900000,
  invitationOnly: true,
});
assert.equal(invitation.text.includes("$"), false);
assert.equal(/sold/i.test(invitation.text), false);
assert.equal(/comparable/i.test(invitation.text), false);
assert.match(invitation.text, /https:\/\/example.test\/cma\/token/);
assert.equal(invitation.html.includes("900"), false);

const shareGrantSource = readFileSync(join(root, "src/lib/cma/share-grant.ts"), "utf8");
assert.equal(shareGrantSource.includes("EMAIL_VERIFY_GRACE"), false);
assert.equal(shareGrantSource.includes("hasClientAccess"), false);
assert.equal(shareGrantSource.includes("hasVerifyGrace"), false);

const publicPage = readFileSync(join(root, "src/app/(marketing)/cma/[token]/page.tsx"), "utf8");
assert.equal(publicPage.includes("decidePublicCmaAccess"), true);
assert.equal(publicPage.includes("recordCmaEngagement"), false);
assert.equal(publicPage.includes("Market analysis"), true);
assert.equal(publicPage.includes("subjectAddress"), false);

const photoRoute = readFileSync(
  join(root, "src/app/api/cma/[token]/photos/[photoId]/route.ts"),
  "utf8",
);
assert.equal(photoRoute.includes("decidePublicCmaAccess"), true);
assert.equal(photoRoute.includes("status: 404"), true);

const webEmail = readFileSync(
  join(root, "src/app/api/agent/cma/studio/[id]/email/route.ts"),
  "utf8",
);
const mobileEmail = readFileSync(
  join(root, "src/app/api/mobile/v2/cma/[id]/email/route.ts"),
  "utf8",
);
assert.equal(webEmail.includes("generateCmaPdfForReport"), false);
assert.equal(mobileEmail.includes("generateCmaPdfForReport"), false);
assert.equal(webEmail.includes("invitationOnly: true"), true);
assert.equal(mobileEmail.includes("invitationOnly: true"), true);

const printHtml = readFileSync(join(root, "src/lib/cma/print-html.ts"), "utf8");
assert.equal(printHtml.includes("Recorded sold price"), true);
assert.equal(printHtml.includes("Prepared for"), true);

const webStudio = readFileSync(join(root, "src/components/agent/CmaStudioClient.tsx"), "utf8");
const nativeStudio = readFileSync(
  join(root, "apps/pro-mobile/src/screens/CmaStudioScreen.tsx"),
  "utf8",
);
const nativeLibrary = readFileSync(join(root, "apps/pro-mobile/src/screens/CmaScreen.tsx"), "utf8");
assert.equal(webStudio.includes("Open branded report"), false);
assert.equal(webStudio.includes("Attach a PDF"), false);
assert.equal(nativeStudio.includes("cmaWhatsAppHref"), false);
assert.equal(nativeLibrary.includes("cmaWhatsAppHref"), false);
assert.equal(webStudio.includes("Email invitation"), true);
assert.equal(nativeStudio.includes("Download PDF"), true);
assert.equal(nativeLibrary.includes("Download PDF"), true);

console.log("cma-recipient-access: ok");
