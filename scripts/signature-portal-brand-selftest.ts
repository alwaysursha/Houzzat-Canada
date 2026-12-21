/**
 * Signature Portal wordmark presentation and favicon raster checks.
 * Run: pnpm signature-portal-brand:selftest
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { trustedBrandingAssetFetchUrl } from "../src/lib/tenancy/branding-assets/trusted-url";
import {
  faviconRasterUsesTransparency,
  parseFaviconRasterSize,
  renderWorkspaceFaviconPng,
} from "../src/lib/tenancy/favicon-raster";
import { renderLogoDisplayPng } from "../src/lib/tenancy/logo-display";
import {
  isSignaturePortalWordmark,
  signaturePortalWordmarkOnDarkSrc,
  SIGNATURE_PORTAL_WORDMARK_ON_DARK_SRC,
} from "../src/lib/tenancy/templates/signature-portal-logo";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const assets = "/Users/ali/.cursor/projects/Volumes-T7-Web-Projects-teamalisyedrealestate/assets";
const wordmarkPath = join(
  assets,
  "Bruce_Bell_Real_Estate_House_Monogram-1-1a5f1e96-66bf-4224-ab9a-738d8b6e9b69.png",
);
const monogramPath = join(
  assets,
  "Navy_interlocking_BB_house_icon-2-b463800d-dde8-49ed-b109-80c9f0151d80.png",
);

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function testWordmarkRatio() {
  assert.equal(isSignaturePortalWordmark(1024, 436), true);
  assert.equal(isSignaturePortalWordmark(1024, 1024), false);
  assert.equal(isSignaturePortalWordmark(145, 100), true);
  assert.equal(isSignaturePortalWordmark(144, 100), false);
  assert.equal(isSignaturePortalWordmark(0, 100), false);
  assert.equal(isSignaturePortalWordmark(Number.NaN, 100), false);
}

function testTemplateUsesWorkspaceLogo() {
  const header = read("src/components/templates/signature-portal/SignaturePortalHeader.tsx");
  const footer = read("src/components/templates/signature-portal/SignaturePortalFooter.tsx");
  const auth = read("src/components/auth/AuthModalProvider.tsx");
  const lockup = read("src/components/templates/signature-portal/SignaturePortalBrandLockup.tsx");
  const brokerage = read("src/components/templates/signature-portal/SignaturePortalBrokerageMark.tsx");
  const about = read("src/components/templates/signature-portal/SignaturePortalAbout.tsx");
  const aboutPage = read("src/app/(marketing)/about/page.tsx");
  const listing = read("src/components/listings/ListingDetailView.tsx");
  const identity = read(
    "src/components/templates/signature-portal/SignaturePortalFooterIdentity.tsx",
  );

  for (const source of [header, footer, auth, lockup, brokerage, about, aboutPage, identity]) {
    assert.equal(source.includes("Bruce Bell"), false);
    assert.equal(source.includes("Bruce_Bell"), false);
    assert.equal(source.includes("Navy_interlocking"), false);
    assert.equal(source.includes("RE/MAX"), false);
    assert.equal(source.includes("houzzatpro.com"), false);
  }

  assert.ok(header.includes("SignaturePortalBrandLockup"));
  assert.ok(header.includes('variant="header"'));
  assert.ok(header.includes("items-center"));
  assert.ok(header.includes("py-3"));
  assert.equal(header.includes("py-4"), false);
  assert.ok(header.includes("Buy"));
  assert.ok(header.includes("duration-300 ease-out"));
  assert.ok(header.includes("duration-200 ease-out"));
  assert.ok(header.includes('appearance="header"'));
  assert.ok(header.includes("md:hidden"));
  assert.ok(header.includes("AuthOpenButton"));
  assert.equal(header.includes("/auth/sign-in"), false);
  assert.equal(header.includes("/auth/sign-up"), false);
  const tools = read("src/components/templates/signature-portal/SignaturePortalTools.tsx");
  assert.ok(tools.includes("AuthOpenButton"));
  assert.ok(tools.includes('callbackUrl={tool.href}'));
  assert.equal(tools.includes("/auth/sign-in"), false);
  assert.ok(tools.includes('href: "/account/saved"'));
  assert.ok(tools.includes('href: "/account/searches"'));
  assert.ok(tools.includes('href: "/account/notifications"'));
  assert.equal(header.includes("SignaturePortalBrokerageMark"), false);
  assert.equal(header.includes("view.brokerage"), false);
  const sheet = read("src/components/mobile/ListingSheetChrome.tsx");
  assert.ok(sheet.includes("isSignaturePortalTemplateId"));
  assert.ok(sheet.includes("signaturePortalWordmarkOnDarkSrc"));
  assert.ok(sheet.includes("SignaturePortalDarkWordmark"));
  assert.ok(sheet.includes("signaturePortalLogoDisplaySrc"));
  assert.ok(sheet.includes("bg-[#F7F5F2]"));
  assert.ok(
    sheet.includes(
      "font-display text-[1.7rem] font-semibold leading-none tracking-tight text-white sm:text-[1.85rem]",
    ),
  );
  assert.ok(footer.includes('variant="footer"'));
  assert.ok(footer.includes("signaturePortalWordmarkOnDarkSrc"));
  assert.ok(footer.includes("SignaturePortalFooterIdentity"));
  assert.ok(footer.includes("darkWordmark ?"));
  assert.ok(identity.includes("SignaturePortalDarkWordmark"));
  assert.ok(identity.includes("phoneHref"));
  assert.ok(identity.includes("bg-transparent"));
  assert.equal(identity.includes("mailto:"), false);
  assert.equal(identity.includes("{email}"), false);
  assert.equal(identity.toLowerCase().includes("trreb"), false);
  assert.equal(identity.toLowerCase().includes("realtor"), false);
  assert.equal(sheet.includes("SignaturePortalFooterIdentity"), false);
  assert.ok(footer.includes("signaturePortalLogoDisplaySrc"));
  assert.ok(footer.includes("framed"));
  assert.ok(footer.includes("!darkWordmark"));
  assert.equal(footer.includes("{email}"), false);
  assert.equal(footer.includes("mailto:"), false);
  assert.ok(footer.includes("bg-transparent"));
  assert.ok(footer.includes("text-[#F7F5F2]/80"));
  assert.equal(footer.includes("bg-surface"), false);
  assert.equal(footer.includes("SIGNATURE_PORTAL_WORDMARK_ON_DARK_SRC"), false);
  assert.ok(footer.includes("showName={false}"));
  assert.ok(footer.includes("HOUZZATPRO_PLATFORM_URL"));
  assert.ok(footer.includes("POWERED_BY_HOUZZATPRO_LABEL"));
  assert.equal(footer.includes("https://houzzatpro.com"), false);
  assert.equal(footer.includes("Powered by HouzzatPRO"), false);
  const listingFooter = read("src/components/listings/ListingDetailFooter.tsx");
  assert.ok(listingFooter.includes("isSignaturePortalTemplateId"));
  assert.ok(listingFooter.includes("SignaturePortalFooter"));
  assert.ok(listingFooter.includes("isListingSheet ?"));
  assert.ok(listingFooter.includes("<SiteFooter embedded"));
  const below = read("src/components/site/MarketingBelowHeader.tsx");
  assert.ok(
    below.includes(
      "royalCollection || prestigeCollection || signaturePortal ? !isPro : !immersive",
    ),
  );
  assert.ok(below.includes("<SignaturePortalFooter"));
  assert.ok(lockup.includes("bg-[#F7F5F2]"));
  assert.ok(header.includes("signaturePortalLogoDisplaySrc"));
  assert.equal(header.includes("framed"), false);
  assert.equal(header.includes("signaturePortalWordmarkOnDarkSrc"), false);
  assert.ok(brokerage.includes("border-white/40"));
  assert.ok(brokerage.includes("bg-transparent"));
  assert.equal(brokerage.includes("bg-[#F7F5F2]"), false);
  assert.ok(brokerage.includes('case "footer":\n      return "items-center gap-2.5"'));
  const footerOrder = [
    "SignaturePortalBrandLockup",
    "{name}",
    "view.title",
    "SignaturePortalBrokerageMark",
    "addressLines.map",
    "{phoneLabel}",
  ];
  let footerCursor = -1;
  for (const token of footerOrder) {
    const at = footer.indexOf(token, footerCursor + 1);
    assert.ok(at > footerCursor, `footer order missing ${token}`);
    footerCursor = at;
  }
  assert.ok(footer.includes("view.brokerageName"));
  assert.ok(auth.includes("isSignaturePortalTemplateId"));
  assert.ok(auth.includes("SignaturePortalAuthLogo"));
  assert.ok(auth.includes('variant="auth"'));
  assert.ok(auth.includes("Continue your registration"));
  assert.equal(auth.includes("SignaturePortalBrokerageMark"), false);
  assert.equal(auth.includes('surface="auth"'), false);
  assert.equal(auth.includes("professionalIdentity.brokerage.logoUrl"), false);
  assert.ok(auth.includes("TenantHeaderBrand"));
  assert.ok(about.includes('surface="about"'));
  assert.ok(about.includes("view.brokerage.logoUrl"));
  assert.ok(about.includes("view.brokerageName"));
  assert.ok(aboutPage.includes("isSignaturePortalTemplateId"));
  assert.ok(aboutPage.includes("SignaturePortalAbout"));
  assert.ok(aboutPage.includes("RoyalCollectionAboutPage"));
  assert.ok(listing.includes('presentation={signaturePortal ? "signature-portal" : "default"}'));
  const related = read("src/components/listings/ListingRelatedSection.tsx");
  const compact = read("src/components/listings/CompactPropertyCard.tsx");
  const compactRail = read("src/components/listings/CompactPropertyCardRail.tsx");
  assert.ok(related.includes("CompactPropertyCardRail"));
  assert.ok(related.includes('presentation={portal ? "signature-portal" : "default"}'));
  assert.equal(related.includes("FreeSwipeRail"), false);
  assert.equal(related.includes('from "@/components/listings/ListingCard"'), false);
  assert.ok(compact.includes('case "signature-portal"'));
  assert.ok(compact.includes("#142B42"));
  assert.ok(compact.includes("#F7F5F2"));
  assert.ok(compact.includes("#D3B46D"));
  assert.ok(compact.includes("listing.isMock"));
  assert.ok(compact.includes("brokerageName"));
  assert.ok(compact.includes("SoldForPrice"));
  assert.ok(compactRail.includes("w-[min(340px,100%)]"));
  assert.ok(compactRail.includes("Previous listings"));
  assert.ok(compactRail.includes("touch-pan-x"));
  assert.ok(brokerage.includes("if (!logo && !label) return null"));
  assert.ok(brokerage.includes("object-contain"));
  assert.equal(brokerage.includes("object-cover"), false);
  assert.equal(brokerage.includes("h-9 w-9"), false);
  assert.ok(lockup.includes('useState<LogoShape>("wide")'));
  assert.ok(lockup.includes('shape === "monogram"'));
  assert.ok(lockup.includes("max-h-[30px]"));
  assert.ok(lockup.includes("max-w-[160px]"));
  assert.ok(lockup.includes("sm:max-h-[45px]"));
  assert.ok(lockup.includes("sm:max-w-[240px]"));
  assert.ok(lockup.includes("logo-display") || header.includes("signaturePortalLogoDisplaySrc"));
  assert.ok(lockup.includes("object-contain"));
  assert.equal(lockup.includes("object-cover"), false);
  assert.match(lockup, /monogram\s*\?\s*"h-9 w-9/);
  assert.ok(header.includes("shrink-0"));
}

function testOtherTemplatesUntouched() {
  const siteHeader = read("src/components/site/SiteHeaderClient.tsx");
  const siteFooter = read("src/components/site/SiteFooter.tsx");
  const tenantBrand = read("src/components/tenancy/TenantHeaderBrand.tsx");
  assert.equal(siteHeader.includes("SignaturePortalBrandLockup"), false);
  assert.equal(siteFooter.includes("SignaturePortalBrandLockup"), false);
  assert.equal(tenantBrand.includes("SignaturePortalBrandLockup"), false);
  assert.equal(siteHeader.includes("SignaturePortalBrokerageMark"), false);
  assert.equal(siteFooter.includes("SignaturePortalBrokerageMark"), false);
  assert.equal(tenantBrand.includes("SignaturePortalBrokerageMark"), false);
  const agentSignatureFooter = read("src/components/templates/agent-signature/AgentSignatureFooter.tsx");
  const teamSignatureFooter = read("src/components/templates/team-signature/TeamSignatureFooter.tsx");
  assert.equal(agentSignatureFooter.includes("SignaturePortalBrokerageMark"), false);
  assert.equal(teamSignatureFooter.includes("SignaturePortalBrokerageMark"), false);
}

function testEmailLayoutUntouched() {
  const email = read("src/lib/email/layout.ts");
  assert.ok(email.includes('width="48" height="48"'));
  assert.equal(email.includes("logo-display"), false);
}

function testTrustedBrandingSources() {
  const workspaceId = "ws_display";
  const key = `workspaces/${workspaceId}/branding/favicon/mark.png`;
  const base = "https://assets.example.com";
  const trusted = trustedBrandingAssetFetchUrl({
    url: `${base}/${key}?token=secret`,
    workspaceId,
    kind: "favicon",
    publicBaseUrl: base,
    tenantOrigin: "https://bruce-bell.houzzatpro.com",
  });
  assert.equal(trusted, `${base}/${key}`);

  const otherHost = trustedBrandingAssetFetchUrl({
    url: `https://evil.example/${key}`,
    workspaceId,
    kind: "favicon",
    publicBaseUrl: base,
    tenantOrigin: "https://bruce-bell.houzzatpro.com",
  });
  assert.equal(otherHost, null);

  const otherWorkspace = trustedBrandingAssetFetchUrl({
    url: `${base}/workspaces/other/branding/favicon/mark.png`,
    workspaceId,
    kind: "favicon",
    publicBaseUrl: base,
    tenantOrigin: "https://bruce-bell.houzzatpro.com",
  });
  assert.equal(otherWorkspace, null);

  const wrongKind = trustedBrandingAssetFetchUrl({
    url: `${base}/workspaces/${workspaceId}/branding/logo/mark.png`,
    workspaceId,
    kind: "favicon",
    publicBaseUrl: base,
    tenantOrigin: "https://bruce-bell.houzzatpro.com",
  });
  assert.equal(wrongKind, null);

  const faviconRoute = read("src/app/api/tenancy/favicon/route.ts");
  const logoRoute = read("src/app/api/tenancy/logo-display/route.ts");
  for (const source of [faviconRoute, logoRoute]) {
    assert.ok(source.includes("trustedBrandingAssetFetchUrl"));
    assert.ok(source.includes('redirect: "error"'));
    assert.ok(source.includes('Vary: "Host"'));
    assert.equal(source.includes('searchParams.get("url")'), false);
  }
  assert.ok(faviconRoute.includes("parseFaviconRasterSize"));
  assert.ok(read("next.config.ts").includes('"sharp"'));
}

function testCmaKeepsAspectRatio() {
  const print = read("src/lib/cma/print-html.ts");
  assert.ok(print.includes("dto.brand.logoUrl"));
  assert.ok(print.includes("object-fit: contain"));
  assert.ok(print.includes("width: auto"));
  assert.ok(print.includes("height: auto"));
}

async function testWideLogoIsNotStretched() {
  const source = await sharp({
    create: {
      width: 200,
      height: 40,
      channels: 4,
      background: { r: 20, g: 40, b: 80, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

  const rendered = await renderWorkspaceFaviconPng(source, 32);
  assert.ok(rendered);
  if (!rendered) return;
  const { data, info } = await sharp(rendered).ensureAlpha().raw().toBuffer({
    resolveWithObject: true,
  });
  assert.equal(info.width, 32);
  assert.equal(info.height, 32);

  let inkRows = 0;
  for (let y = 0; y < info.height; y += 1) {
    let ink = false;
    for (let x = 0; x < info.width; x += 1) {
      const alpha = data[(y * info.width + x) * 4 + 3];
      if (alpha > 0) ink = true;
    }
    if (ink) inkRows += 1;
  }
  assert.ok(inkRows < 16, `wide mark was stretched to ${inkRows} rows`);
  assert.ok(inkRows >= 4);
}

async function testApprovedMonogramFavicons() {
  const source = readFileSync(monogramPath);
  const before = await sharp(source).metadata();
  assert.equal(before.width, 1024);
  assert.equal(before.height, 1024);
  assert.equal(before.hasAlpha, true);

  const browser = await renderWorkspaceFaviconPng(source, 32);
  const apple = await renderWorkspaceFaviconPng(source, 180);
  assert.ok(browser);
  assert.ok(apple);
  if (!browser || !apple) return;

  const browserMeta = await sharp(browser).metadata();
  const appleMeta = await sharp(apple).metadata();
  assert.equal(browserMeta.width, 32);
  assert.equal(browserMeta.height, 32);
  assert.equal(appleMeta.width, 180);
  assert.equal(appleMeta.height, 180);

  const browserRaw = await sharp(browser).ensureAlpha().raw().toBuffer({
    resolveWithObject: true,
  });
  let transparent = 0;
  for (let i = 3; i < browserRaw.data.length; i += 4) {
    if (browserRaw.data[i] === 0) transparent += 1;
  }
  assert.ok(transparent > 0, "browser favicon dropped the source transparency");

  const appleRaw = await sharp(apple).ensureAlpha().raw().toBuffer({
    resolveWithObject: true,
  });
  const corner = appleRaw.data.subarray(0, 4);
  assert.deepEqual([corner[0], corner[1], corner[2], corner[3]], [255, 255, 255, 255]);
  let opaque = 0;
  for (let i = 3; i < appleRaw.data.length; i += 4) {
    if (appleRaw.data[i] === 255) opaque += 1;
  }
  assert.equal(opaque, 180 * 180);

  const after = await sharp(source).metadata();
  assert.equal(after.width, before.width);
  assert.equal(after.height, before.height);
}

async function testApprovedWordmarkDisplayTrim() {
  const source = readFileSync(wordmarkPath);
  const before = await sharp(source).metadata();
  const display = await renderLogoDisplayPng(source);
  assert.equal(display.kind, "trimmed");
  if (display.kind !== "trimmed") return;
  const after = await sharp(display.png).metadata();
  assert.ok((after.height ?? 0) < (before.height ?? 0) / 2);
  const desktopHeight = 240 * ((after.height ?? 1) / (after.width ?? 1));
  const mobileHeight = 160 * ((after.height ?? 1) / (after.width ?? 1));
  assert.ok(desktopHeight < 72, `desktop display height ${desktopHeight}`);
  assert.ok(mobileHeight < 48, `mobile display height ${mobileHeight}`);
  const again = await sharp(source).metadata();
  assert.equal(again.width, before.width);
  assert.equal(again.height, before.height);

  const monogram = await renderLogoDisplayPng(readFileSync(monogramPath));
  assert.equal(monogram.kind, "original");
}

async function testApprovedWordmarkRatio() {
  const meta = await sharp(readFileSync(wordmarkPath)).metadata();
  assert.equal(meta.width, 1024);
  assert.equal(meta.height, 436);
  assert.equal(isSignaturePortalWordmark(meta.width ?? 0, meta.height ?? 0), true);
  assert.equal(faviconRasterUsesTransparency(16), true);
  assert.equal(faviconRasterUsesTransparency(180), false);
  assert.equal(parseFaviconRasterSize(null), 32);
  assert.equal(parseFaviconRasterSize("512"), 512);
  assert.equal(parseFaviconRasterSize("64"), 32);
}

async function testLightWordmarkFile() {
  assert.equal(signaturePortalWordmarkOnDarkSrc("bruce-bell"), SIGNATURE_PORTAL_WORDMARK_ON_DARK_SRC);
  assert.equal(signaturePortalWordmarkOnDarkSrc("north-shore"), null);
  assert.equal(signaturePortalWordmarkOnDarkSrc(null), null);
  const file = readFileSync(join(root, "public/templates/signature-portal/wordmark-on-dark.png"));
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 1024);
  assert.equal(info.height, 436);
  let edgeInk = 0;
  let darkFringe = 0;
  let gold = 0;
  const w = info.width;
  const h = info.height;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const r = data[i] ?? 0;
      const g = data[i + 1] ?? 0;
      const b = data[i + 2] ?? 0;
      const a = data[i + 3] ?? 0;
      const edge = x < 2 || y < 2 || x >= w - 2 || y >= h - 2;
      if (edge && a > 0) edgeInk += 1;
      if (a > 80 && r < 40 && g < 40 && b < 40) darkFringe += 1;
      if (a > 80 && r > 150 && g > 90 && g < 210 && b < 90 && r > g && g > b) gold += 1;
    }
  }
  assert.equal(edgeInk, 0);
  assert.equal(darkFringe, 0);
  assert.ok(gold > 500, `gold pixels ${gold}`);
}

function testUniversalHeroSearch() {
  const home = read("src/components/templates/signature-portal/SignaturePortalHome.tsx");
  const hero = read(
    "src/components/templates/signature-portal/SignaturePortalHeroSearch.tsx",
  );
  const houzzat = read("src/components/home/HomeHeroSearch.tsx");

  assert.ok(home.includes("Find Your Next Home in Ontario"));
  assert.ok(home.includes('id="home-hero"'));
  assert.equal(home.includes("Search homes and connect with a local agent."), false);
  assert.equal(home.includes("{subtitle}"), false);
  assert.equal(home.includes("min-h-[28rem]"), false);
  assert.ok(home.includes("What&apos;s My Home Worth?"));
  assert.ok(home.includes('href="/home-valuation"'));
  assert.ok(home.includes("<MortgageCentre compact />"));
  assert.ok(home.includes("hero-ontario-neighbourhood.webp"));

  assert.equal(hero.includes('role="tablist"'), false);
  assert.equal(hero.includes("Buy"), false);
  assert.equal(hero.includes("Lease"), false);
  assert.equal(hero.includes("Sold"), false);
  assert.equal(hero.includes("propertyType"), false);
  assert.equal(hero.includes("minPrice"), false);
  assert.equal(hero.includes("minBeds"), false);
  assert.ok(hero.includes("LazyAddressAutocomplete"));
  assert.ok(hero.includes("portalDesktopSuggestions"));
  assert.ok(hero.includes("data-portal-anchor"));
  assert.equal(hero.includes("transactionType={tab"), false);
  assert.ok(hero.includes('transactionType: "ALL"'));
  assert.ok(hero.includes("routeFreeTextInventorySearch"));
  assert.ok(hero.includes("Address, city, or MLS®"));
  assert.ok(hero.includes("!pl-11"));
  assert.ok(hero.includes("md:!pl-12"));
  assert.ok(hero.includes("items-center justify-center"));
  const autocomplete = read("src/components/listings/AddressAutocomplete.tsx");
  assert.ok(autocomplete.includes("houzzatMobileSearch"));
  assert.ok(autocomplete.includes("dismissMobileSheetForNavigation"));
  const bottomNav = read("src/components/site/MobileBottomNav.tsx");
  assert.ok(bottomNav.includes('openAuth({ mode: "sign-in", callbackUrl: "/account" })'));
  assert.equal(hero.includes("px-3"), false);
  assert.equal(hero.includes("md:px-4"), false);

  assert.ok(houzzat.includes('type Mode = "buy" | "rent" | "sell"'));
  assert.ok(houzzat.includes("routeFreeTextInventorySearch"));
  console.log("[hero] Signature Portal universal search PASS");
}

async function main() {
  testWordmarkRatio();
  testTemplateUsesWorkspaceLogo();
  testUniversalHeroSearch();
  await testLightWordmarkFile();
  testOtherTemplatesUntouched();
  testEmailLayoutUntouched();
  testTrustedBrandingSources();
  testCmaKeepsAspectRatio();
  await testWideLogoIsNotStretched();
  await testApprovedMonogramFavicons();
  await testApprovedWordmarkDisplayTrim();
  await testApprovedWordmarkRatio();
  console.log("signature-portal-brand:selftest passed");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
