/**
 * Prestige Collection — Signature One stays operator-assigned and tenant-neutral.
 * Run: node --import tsx scripts/prestige-collection-signature-one-selftest.ts
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EMPTY_PUBLIC_PROFESSIONAL_IDENTITY } from "../src/lib/tenancy/professional-identity/types";
import type { MarketingPresentationBrand } from "../src/lib/tenancy/marketing-presentation-brand";
import {
  DEFAULT_TEMPLATE_ID,
  PRESTIGE_COLLECTION_ONE_TEMPLATE_ID,
  getTemplate,
  listSelectableTemplates,
  requireMasterAdminAssignableThemeId,
  requireValidSelectableThemeId,
  resolvePersistedPublicTemplateId,
  resolveTemplateIdFromThemeId,
} from "../src/lib/tenancy/templates";
import { resolvePrestigeCollectionView } from "../src/lib/tenancy/templates/resolve-prestige-collection-view";
import {
  prestigeHasWebsiteWordmark,
  prestigeWebsiteLogo,
  prestigeWebsiteMark,
  prestigeWebsitePortrait,
  prestigeWebsitePortraitMobile,
} from "../src/lib/tenancy/templates/prestige-workspace-content";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const themeId = "prestige-collection-one:signature";

const template = getTemplate(PRESTIGE_COLLECTION_ONE_TEMPLATE_ID);
assert.ok(template);
assert.equal(template.label, "Prestige Collection — Signature One");
assert.equal(template.selectable, false);
assert.equal(template.presentationReady, false);
assert.equal(template.themes[0]?.id, themeId);
assert.equal(
  listSelectableTemplates().some((entry) => entry.id === PRESTIGE_COLLECTION_ONE_TEMPLATE_ID),
  false,
);
assert.throws(() => requireValidSelectableThemeId(themeId));
assert.equal(requireMasterAdminAssignableThemeId(themeId), themeId);
assert.equal(resolveTemplateIdFromThemeId(themeId), DEFAULT_TEMPLATE_ID);
assert.equal(resolvePersistedPublicTemplateId(themeId), PRESTIGE_COLLECTION_ONE_TEMPLATE_ID);
assert.equal(resolvePersistedPublicTemplateId("royal-collection-one:signature"), "royal-collection-one");

function brand(displayName: string, portrait: string | null): MarketingPresentationBrand {
  return {
    displayName,
    tagline: "",
    workspaceSlug: "example-brand",
    workspaceId: "ws_example",
    poweredByHouzzatPro: true,
    isHouzzatWorkspace: false,
    logoUrl: null,
    brokerageLogoUrl: null,
    faviconUrl: null,
    ogImageUrl: null,
    colors: {
      primary: "#060607",
      secondary: "#111114",
      accent: "#C9A86A",
      surface: "#F2EEE6",
      ink: "#060607",
    },
    contact: { email: "owner@example-brand.test", phone: "4165550100" },
    footerLegalText: null,
    seoDescription: "",
    version: 1,
    publicOrigin: "https://example-brand.houzzatpro.com",
    canonicalOrigin: "https://example-brand.houzzatpro.com",
    templateId: PRESTIGE_COLLECTION_ONE_TEMPLATE_ID,
    agent: null,
    professionalIdentity: {
      ...EMPTY_PUBLIC_PROFESSIONAL_IDENTITY,
      agent: {
        ...EMPTY_PUBLIC_PROFESSIONAL_IDENTITY.agent,
        name: displayName,
        photoUrl: portrait,
      },
    },
    teamRoster: {
      aboutText: null,
      serviceAreas: ["Harbourfront"],
      leaderMemberId: null,
      members: [],
    },
    templatePreview: null,
  };
}

const first = resolvePrestigeCollectionView(brand("Example Team", null));
const second = resolvePrestigeCollectionView(brand("Second Team", "https://example.test/portrait.jpg"));
assert.equal(first.brandName, "Example Team");
assert.equal(second.brandName, "Second Team");
assert.equal(first.portraitUrl, null);
assert.equal(second.portraitUrl, null);
assert.deepEqual(first.serviceAreas, ["Harbourfront"]);
assert.notEqual(first.brandName, second.brandName);

const websitePortrait = "/tenant-website/vanita-bassi/portrait.png";
const vanita = brand("Workspace", "https://example.test/profile-photo.jpg");
vanita.workspaceId = "cmxdlx461000g08l2imwnqd8p";
vanita.workspaceSlug = "vanita-bassi";
const vanitaView = resolvePrestigeCollectionView(vanita);
assert.equal(vanitaView.portraitUrl, websitePortrait);
assert.equal(vanitaView.portraitMobileUrl, "/tenant-website/vanita-bassi/portrait-mobile.png");
assert.equal(first.portraitMobileUrl, null);
assert.equal(
  resolvePrestigeCollectionView({ ...vanita, workspaceSlug: "another-team" }).portraitMobileUrl,
  null,
);
assert.equal(existsSync(join(root, "public/tenant-website/vanita-bassi/portrait-mobile.png")), true);
assert.equal(
  resolvePrestigeCollectionView({
    ...vanita,
    logoUrl: "https://example.test/other-logo.png",
  }).logoUrl,
  "https://example.test/other-logo.png",
);
assert.notEqual(vanitaView.portraitUrl, "https://example.test/profile-photo.jpg");
assert.equal(
  resolvePrestigeCollectionView({ ...vanita, workspaceSlug: "another-team" }).portraitUrl,
  null,
);
assert.equal(
  resolvePrestigeCollectionView({ ...vanita, workspaceId: "ws_other" }).portraitUrl,
  null,
);
assert.equal(existsSync(join(root, "public/tenant-website/vanita-bassi/portrait.png")), true);
const websiteLogo = "/tenant-website/vanita-bassi/logo.png";
const websiteMark = "/tenant-website/vanita-bassi/mark.svg";
assert.equal(prestigeWebsiteLogo(vanita.workspaceId, vanita.workspaceSlug), websiteLogo);
assert.equal(prestigeWebsiteMark(vanita.workspaceId, vanita.workspaceSlug), websiteMark);
assert.equal(prestigeWebsiteLogo(vanita.workspaceId, "another-team"), null);
assert.equal(prestigeWebsiteLogo("ws_other", vanita.workspaceSlug), null);
assert.equal(prestigeHasWebsiteWordmark(vanita.workspaceSlug), true);
assert.equal(prestigeHasWebsiteWordmark("another-team"), false);
assert.equal(prestigeHasWebsiteWordmark("houzzat"), false);
assert.equal(
  resolvePrestigeCollectionView({ ...vanita, logoUrl: websiteLogo }).headerWordmark,
  true,
);
assert.equal(
  resolvePrestigeCollectionView({
    ...vanita,
    logoUrl: "https://example.test/other-logo.png",
  }).headerWordmark,
  false,
);
assert.equal(
  resolvePrestigeCollectionView({
    ...vanita,
    workspaceSlug: "another-team",
    logoUrl: websiteLogo,
  }).headerWordmark,
  false,
);
assert.equal(existsSync(join(root, "public/tenant-website/vanita-bassi/logo.png")), true);
assert.equal(existsSync(join(root, "public/tenant-website/vanita-bassi/mark.svg")), true);

const ahsanId = "cmxgbu7x1002q08jqdvkcdh2q";
const ahsanSlug = "ahsan-wali";
const ahsanPortrait = "/tenant-website/ahsan-wali/portrait.png";
const ahsanCutout = "/tenant-website/ahsan-wali/portrait-mobile.png";
const ahsanLogo = "/tenant-website/ahsan-wali/logo.png";
const ahsanMark = "/tenant-website/ahsan-wali/mark.svg";
const ahsan = brand("Team Ahsan Wali", "https://example.test/ahsan-profile.jpg");
ahsan.workspaceId = ahsanId;
ahsan.workspaceSlug = ahsanSlug;
ahsan.teamRoster = {
  aboutText: null,
  serviceAreas: [],
  leaderMemberId: null,
  members: [],
};
ahsan.professionalIdentity = {
  ...ahsan.professionalIdentity,
  brokerage: {
    ...ahsan.professionalIdentity.brokerage,
    name: "Cityscape Real Estate Ltd.",
    phone: "(905) 997 - 3632",
    address: "885 Plymouth Dr #2\nMississauga, ON L5V 0B5",
  },
};
const ahsanView = resolvePrestigeCollectionView(ahsan);
assert.equal(ahsanView.portraitUrl, ahsanPortrait);
assert.equal(ahsanView.portraitMobileUrl, ahsanCutout);
assert.equal(ahsanView.territory, "Toronto & the GTA");
assert.equal(ahsanView.brokerageName, "Cityscape Real Estate Ltd.");
assert.equal(ahsanView.brokerageAddress, "885 Plymouth Dr #2\nMississauga, ON L5V 0B5");
assert.notEqual(ahsanView.portraitUrl, vanitaView.portraitUrl);
assert.notEqual(ahsanView.portraitMobileUrl, vanitaView.portraitMobileUrl);
assert.equal(ahsanView.portraitUrl === "https://example.test/ahsan-profile.jpg", false);
assert.equal(prestigeWebsiteLogo(ahsanId, ahsanSlug), ahsanLogo);
assert.equal(prestigeWebsiteMark(ahsanId, ahsanSlug), ahsanMark);
assert.equal(prestigeWebsiteLogo(ahsanId, vanita.workspaceSlug), null);
assert.equal(prestigeWebsiteLogo(vanita.workspaceId, ahsanSlug), null);
assert.equal(prestigeWebsitePortrait(ahsanId, vanita.workspaceSlug), null);
assert.equal(prestigeWebsitePortrait(vanita.workspaceId, ahsanSlug), null);
assert.equal(prestigeWebsitePortraitMobile(vanita.workspaceId, ahsanSlug), null);
assert.equal(prestigeHasWebsiteWordmark(ahsanSlug), true);
assert.equal(
  resolvePrestigeCollectionView({ ...ahsan, logoUrl: ahsanLogo }).headerWordmark,
  true,
);
assert.equal(
  resolvePrestigeCollectionView({ ...ahsan, workspaceSlug: "vanita-bassi", logoUrl: ahsanLogo }).headerWordmark,
  false,
);
assert.equal(existsSync(join(root, "public/tenant-website/ahsan-wali/logo.png")), true);
assert.equal(existsSync(join(root, "public/tenant-website/ahsan-wali/portrait.png")), true);
assert.equal(existsSync(join(root, "public/tenant-website/ahsan-wali/portrait-mobile.png")), true);
assert.equal(existsSync(join(root, "public/tenant-website/ahsan-wali/mark.svg")), true);
assert.equal(vanitaView.portraitUrl, websitePortrait);
assert.equal(vanitaView.brokerageAddress, null);

const componentDir = join(root, "src/components/templates/prestige-collection");
const source = readdirSync(componentDir)
  .filter((name) => name.endsWith(".tsx") || name.endsWith(".ts") || name.endsWith(".css"))
  .map((name) => readFileSync(join(componentDir, name), "utf8"))
  .join("\n");
for (const forbidden of [
  "Vanita",
  "Ahsan",
  "ahsansellshome",
  "Northstar",
  "vanitahomes",
  "4168055672",
  "9054561177",
  "demo@",
  "password",
]) {
  assert.equal(source.includes(forbidden), false, forbidden);
}
assert.equal(source.includes("/api/listings/home-rails"), true);
assert.equal(source.includes("vanita-bassi-portrait"), false);
assert.equal(source.includes("tenant-website"), false);
const resolverSource = readFileSync(
  join(root, "src/lib/tenancy/templates/resolve-prestige-collection-view.ts"),
  "utf8",
);
assert.equal(resolverSource.includes("identity.agent.photoUrl || agent?.photoUrl"), false);
assert.equal(resolverSource.includes("prestigeWebsitePortrait"), true);
assert.equal(source.includes("framer-motion"), true);
assert.equal(source.includes("lenis"), true);
assert.equal(source.includes("pc.intro.seen"), true);
assert.equal(source.includes("duration: 1.15"), true);

console.log("prestige-collection-signature-one-selftest: ok");
