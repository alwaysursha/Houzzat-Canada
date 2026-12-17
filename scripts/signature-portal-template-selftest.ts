/**
 * Signature Portal stays selectable and does not replace other templates.
 * Run: node --import tsx scripts/signature-portal-template-selftest.ts
 */
import assert from "node:assert/strict";
import {
  DEFAULT_TEMPLATE_ID,
  SIGNATURE_PORTAL_TEMPLATE_ID,
  getTemplate,
  isSignaturePortalTemplateId,
  listSelectableTemplates,
  resolveTemplateIdFromThemeId,
} from "../src/lib/tenancy/templates";
import { whatsappTemplateKind } from "../src/lib/tenancy/resolve-tenant-whatsapp";
import { SIGNATURE_PORTAL_CARD_WIDTH_CLASS } from "../src/components/home/signature-portal-card-width";
import { resolveSignaturePortalView } from "../src/lib/tenancy/templates/resolve-signature-portal-view";
import { signaturePortalWordmarkOnDarkSrc } from "../src/lib/tenancy/templates/signature-portal-logo";
import { EMPTY_PUBLIC_PROFESSIONAL_IDENTITY } from "../src/lib/tenancy/professional-identity/types";
import type { MarketingPresentationBrand } from "../src/lib/tenancy/marketing-presentation-brand";

const template = getTemplate(SIGNATURE_PORTAL_TEMPLATE_ID);
assert.ok(template);
assert.equal(template.label, "Signature Portal — Semi-Branded");
assert.equal(template.selectable, true);
assert.equal(template.presentationReady, true);
assert.equal(template.themes[0]?.id, "signature-portal:semi-branded");
assert.equal(template.themes[0]?.palette.primary, "#142B42");
assert.equal(
  resolveTemplateIdFromThemeId("signature-portal:semi-branded"),
  SIGNATURE_PORTAL_TEMPLATE_ID,
);
assert.equal(resolveTemplateIdFromThemeId(null), DEFAULT_TEMPLATE_ID);
assert.equal(resolveTemplateIdFromThemeId("agent-signature:navy"), "agent-signature");
assert.ok(
  listSelectableTemplates().some((entry) => entry.id === SIGNATURE_PORTAL_TEMPLATE_ID),
);
assert.equal(whatsappTemplateKind(SIGNATURE_PORTAL_TEMPLATE_ID), "AGENT");
assert.equal(isSignaturePortalTemplateId("default-signature"), false);
assert.match(SIGNATURE_PORTAL_CARD_WIDTH_CLASS, /\/4\)/);

const brand = {
  displayName: "North Shore Homes",
  tagline: "Local guidance",
  workspaceSlug: "north-shore",
  workspaceId: "ws_test",
  poweredByHouzzatPro: true,
  isHouzzatWorkspace: false,
  logoUrl: null,
  brokerageLogoUrl: null,
  faviconUrl: null,
  ogImageUrl: null,
  colors: {
    primary: "#142B42",
    secondary: "#203D58",
    accent: "#142B42",
    surface: "#F7F5F2",
    ink: "#101B2D",
  },
  contact: { email: "office@example.com", phone: "555-0100" },
  footerLegalText: null,
  seoDescription: "",
  version: 1,
  publicOrigin: "http://127.0.0.1:3000",
  canonicalOrigin: "http://127.0.0.1:3000",
  templateId: SIGNATURE_PORTAL_TEMPLATE_ID,
  agent: {
    name: "Alex North",
    title: "Salesperson",
    photoUrl: null,
    bio: null,
    brokerageName: "North Brokerage",
    brokerageLogoUrl: null,
    brokeragePhone: null,
    phone: "555-0101",
    email: "alex@example.com",
    markets: ["Kitchener"],
  },
  professionalIdentity: EMPTY_PUBLIC_PROFESSIONAL_IDENTITY,
  teamRoster: null,
  templatePreview: null,
} satisfies MarketingPresentationBrand;

const view = resolveSignaturePortalView(brand);
assert.equal(view.name, "Alex North");
assert.equal(view.brokerageName, "North Brokerage");
assert.equal(view.brokerage.logoUrl, null);
assert.equal(view.photoUrl, null);
assert.equal(view.bio, null);
assert.deepEqual(view.markets, ["Kitchener"]);
assert.equal(view.name.includes("Bruce"), false);
assert.equal(view.workspaceSlug, "north-shore");
assert.equal(signaturePortalWordmarkOnDarkSrc(view.workspaceSlug), null);

const registered = resolveSignaturePortalView({
  ...brand,
  brokerageLogoUrl: "https://cdn.example.test/fallback.png",
  agent: brand.agent
    ? { ...brand.agent, bio: "Local notes" }
    : null,
  professionalIdentity: {
    agent: {
      name: "Alex North",
      designation: "Broker",
      cellPhone: null,
      photoUrl: "https://cdn.example.test/portrait.jpg",
    },
    brokerage: {
      name: "Registered Brokerage",
      address: "1 Main St",
      phone: null,
      fax: null,
      logoUrl: "https://cdn.example.test/registered.png",
    },
  },
});
assert.equal(registered.name, "Alex North");
assert.equal(registered.title, "Broker");
assert.equal(registered.brokerageName, "Registered Brokerage");
assert.equal(registered.brokerage.logoUrl, "https://cdn.example.test/registered.png");
assert.equal(registered.photoUrl, "https://cdn.example.test/portrait.jpg");
assert.equal(registered.bio, "Local notes");

const nameWithoutLogo = resolveSignaturePortalView({
  ...brand,
  brokerageLogoUrl: "https://cdn.example.test/fallback.png",
  professionalIdentity: {
    agent: {
      name: null,
      designation: null,
      cellPhone: null,
      photoUrl: null,
    },
    brokerage: {
      name: "Registered Brokerage",
      address: null,
      phone: null,
      fax: null,
      logoUrl: null,
    },
  },
});
assert.equal(nameWithoutLogo.brokerageName, "Registered Brokerage");
assert.equal(nameWithoutLogo.brokerage.logoUrl, "https://cdn.example.test/fallback.png");

console.log("signature-portal-template-selftest: ok");
