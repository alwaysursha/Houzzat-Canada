/**
 * Master Admin identity and branding preparation.
 * Hermetic. No database, network, production users, or invitations.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  configuredWebsitePortraitUrl,
  headshotChangeTouchesWebsitePortrait,
  separateWebsitePortraitUrl,
} from "@/lib/tenancy/agent-photo";
import {
  parseOwnerProfilePreparation,
} from "@/lib/platform/agent/owner-signature-profile";
import { parseWorkspaceBrandColours } from "@/lib/platform/branding/workspace-branding";
import { inviteAcceptanceProfileAction } from "@/lib/workspace-invite";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

const BRUCE = "ws_bruce_fixture";
const VANITA = "ws_vanita_fixture";
const VANITA_PORTRAIT =
  "https://cdn.example.com/workspaces/ws_vanita_fixture/branding/agent-profile/portrait.png";
const BRUCE_HEADSHOT =
  "https://cdn.example.com/workspaces/ws_bruce_fixture/agents/owner/profile/head.png";

{
  assert.equal(inviteAcceptanceProfileAction(true), "keep-prepared-profile");
  assert.equal(inviteAcceptanceProfileAction(false), "seed-new-account");
  const invite = read("src/lib/workspace-invite.ts");
  assert.equal(invite.includes("applyAdminManagedAgentProfile"), false);
  const accept = invite.slice(invite.indexOf("export async function acceptWorkspaceInvite"));
  assert.equal(accept.includes("applyAdminManagedAgentProfile"), false);
  assert.equal(accept.includes("applyInviteSnapshotIfPresent"), false);
  const activation = read("src/lib/platform/activation/complete.ts");
  const update = activation.slice(activation.indexOf("await db.user.update"));
  const data = update.slice(0, update.indexOf("await db.workspaceOwnerActivation"));
  assert.match(data, /password: hashed/);
  assert.match(data, /emailVerified: now/);
  assert.equal(data.includes("name:"), false);
  assert.equal(data.includes("phone:"), false);
  assert.equal(data.includes("image:"), false);
  assert.equal(data.includes("agentProfile"), false);
  console.log("  ✓ activation keeps the prepared profile");
}

{
  const prepared = parseOwnerProfilePreparation({
    firstName: "Bruce",
    lastName: "Bell",
    bio: "Signature Portal broker.",
    designation: "Broker",
    brokerageName: "Bruce Bell Real Estate",
    phone: "4165550100",
    jurisdiction: "CA-ON",
    recoLicenseNumber: "1234567",
    recoLicenseExpiresAt: "2030-01-15",
    markets: ["Toronto", "Peel Region"],
  });
  assert.equal(prepared.ok, true);
  if (!prepared.ok) throw new Error("profile");
  assert.equal(prepared.patch.firstName, "Bruce");
  assert.equal(prepared.patch.lastName, "Bell");
  assert.equal(prepared.patch.bio, "Signature Portal broker.");
  assert.deepEqual(prepared.patch.markets, ["Toronto", "Peel Region"]);
  assert.ok(prepared.patch.phone?.phoneE164);

  const cleared = parseOwnerProfilePreparation({
    firstName: "Bruce",
    lastName: "Bell",
    bio: "   ",
    phone: "",
    brokerageName: "",
    markets: [],
  });
  assert.equal(cleared.ok, true);
  if (!cleared.ok) throw new Error("cleared");
  assert.equal(cleared.patch.bio, null);
  assert.equal(cleared.patch.phone, null);
  assert.equal(cleared.patch.brokerageName, null);
  assert.deepEqual(cleared.patch.markets, []);

  const unknown = parseOwnerProfilePreparation({ markets: ["Not A Real City"] });
  assert.equal(unknown.ok, false);

  const profileSource = read("src/lib/platform/agent/owner-signature-profile.ts");
  assert.equal(profileSource.includes("workspaceTeamMember"), false);
  assert.equal(profileSource.includes("user.create"), false);
  assert.equal(profileSource.includes("workspaceMember.create"), false);
  assert.match(profileSource, /if \(isPrimary\)/);
  console.log("  ✓ owner profile preparation stays on the existing records");
}

{
  const colours = parseWorkspaceBrandColours({
    primaryColor: "#142b42",
    secondaryColor: "",
    accentColor: "#C4A46B",
  });
  assert.equal(colours.ok, true);
  if (!colours.ok) throw new Error("colours");
  assert.equal(colours.colours.primaryColor, "#142B42");
  assert.equal(colours.colours.secondaryColor, null);
  assert.equal(colours.colours.accentColor, "#C4A46B");
  const bad = parseWorkspaceBrandColours({ primaryColor: "navy" });
  assert.equal(bad.ok, false);

  const route = read(
    "src/app/api/platform/v1/workspaces/[workspaceId]/branding/assets/route.ts",
  );
  assert.match(route, /runPlatformRouteWithOperator/);
  assert.match(route, /saveWorkspaceBrandingAssetById/);
  assert.equal(route.includes("requireHostBoundOwnerOnboardingContext"), false);
  const writer = read("src/lib/tenancy/branding-assets/manage.ts");
  assert.match(writer, /export async function saveWorkspaceBrandingAssetById/);
  assert.match(writer, /version: \{ increment: 1 \}/);
  console.log("  ✓ branding edits reuse the existing asset store");
}

{
  assert.equal(separateWebsitePortraitUrl(VANITA, VANITA_PORTRAIT), VANITA_PORTRAIT);
  assert.equal(separateWebsitePortraitUrl(BRUCE, VANITA_PORTRAIT), null);
  assert.equal(
    headshotChangeTouchesWebsitePortrait({
      workspaceId: VANITA,
      previousUserImage: BRUCE_HEADSHOT,
      previousBrandingPhoto: VANITA_PORTRAIT,
    }),
    "preserve",
  );
  assert.equal(
    headshotChangeTouchesWebsitePortrait({
      workspaceId: BRUCE,
      previousUserImage: BRUCE_HEADSHOT,
      previousBrandingPhoto: BRUCE_HEADSHOT,
    }),
    "preserve",
  );
  const vanita =
    "https://branding-assets.houzzatpro.com/workspaces/cmxdlx461000g08l2imwnqd8p/agents/cmxdlx474000h08l2uf43c5d6/profile/6988f96144f5186261f12dac.jpg";
  assert.equal(
    configuredWebsitePortraitUrl("cmxdlx461000g08l2imwnqd8p", vanita),
    vanita,
  );
  assert.equal(separateWebsitePortraitUrl("cmxdlx461000g08l2imwnqd8p", vanita), null);
  assert.equal(
    headshotChangeTouchesWebsitePortrait({
      workspaceId: "cmxdlx461000g08l2imwnqd8p",
      previousUserImage: vanita,
      previousBrandingPhoto: vanita,
    }),
    "preserve",
  );
  const photo = read("src/lib/tenancy/branding-assets/agent-user-profile-photo.ts");
  assert.match(photo, /headshotChangeTouchesWebsitePortrait/);
  assert.equal(photo.includes("syncBrandingPortraitIfStillPrimary"), false);
  const session = read("src/app/api/mobile/v2/workspaces/[workspaceId]/session/route.ts");
  assert.match(session, /version: membership\.workspace\.branding\?\.version/);
  console.log("  ✓ portraits stay independent and mobile branding carries a version");
}

{
  const schema = read("prisma/schema.prisma");
  assert.equal(schema.includes("socialProfiles"), false);
  assert.equal(schema.includes("spokenLanguages"), false);
  assert.equal(schema.includes("presentationSnapshot"), false);
  const activationRoute = read(
    "src/app/api/platform/v1/workspaces/[workspaceId]/send-activation/route.ts",
  );
  assert.equal(activationRoute.includes("bruce"), false);
  console.log("  ✓ no new profile columns and no Bruce invitation");
}

console.log("\nmaster-admin-agent-identity selftest: OK");
