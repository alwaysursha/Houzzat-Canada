/**
 * Prestige Collection — Signature One stays operator-assigned and tenant-neutral.
 * Run: node --import tsx scripts/prestige-collection-signature-one-selftest.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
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
assert.equal(second.portraitUrl, "https://example.test/portrait.jpg");
assert.deepEqual(first.serviceAreas, ["Harbourfront"]);
assert.notEqual(first.brandName, second.brandName);

const componentDir = join(root, "src/components/templates/prestige-collection");
const source = readdirSync(componentDir)
  .filter((name) => name.endsWith(".tsx") || name.endsWith(".ts") || name.endsWith(".css"))
  .map((name) => readFileSync(join(componentDir, name), "utf8"))
  .join("\n");
for (const forbidden of [
  "Vanita",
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
assert.equal(source.includes("framer-motion"), true);
assert.equal(source.includes("lenis"), true);
assert.equal(source.includes("pc.intro.seen"), true);
assert.equal(source.includes("duration: 1.15"), true);

console.log("prestige-collection-signature-one-selftest: ok");
