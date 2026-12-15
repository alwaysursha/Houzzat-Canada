/**
 * Universal CMA Report V1.0 freeze.
 * Locks the approved Letter template, sold-price separation, and delivery guards.
 * The Emerald stylesheet is the visual fixture. Do not regenerate it for a redesign.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reportForPublicDelivery } from "../../../src/lib/cma/published-revision.ts";
import { renderCmaPrintHtml } from "../../../src/lib/cma/print-html.ts";
import { reportPalette } from "../../../src/lib/cma/report-theme.ts";
import {
  emailDeliveryDecision,
  planCmaPdfAttachment,
} from "../../../src/lib/cma/pdf-attachment.ts";
import { sendRenderedEmail } from "../../../src/lib/email/send.ts";
import { CMA_STAGING_BRANCH_ID } from "../../../src/lib/staging/isolation.ts";
import {
  SAMPLE_THEME_IDS,
  buildSamplePresentation,
} from "../../../src/lib/cma/sample-report.ts";

const APPROVED_COMMIT = "6ed01b0f1b7ac1321a5830080f83cdc3e59fd28f";
const EMERALD_CSS = readFileSync(
  new URL("./fixtures/cma-report-v1-emerald.css", import.meta.url),
  "utf8",
);

function styleOf(html: string): string {
  const style = html.match(/<style>([\s\S]*)<\/style>/)?.[1];
  assert.ok(style, "report stylesheet missing");
  return style;
}

async function run() {
  console.log("\n=== UNIVERSAL CMA REPORT V1.0 ===\n");
  console.log(`[0] Approved checkpoint ${APPROVED_COMMIT}`);

  console.log("[1] Emerald stylesheet matches the approved fixture...");
  {
    const html = renderCmaPrintHtml(buildSamplePresentation("emerald"));
    assert.equal(styleOf(html), EMERALD_CSS);
    assert.match(html, /class="report-title"/);
    assert.match(html, /\$1,025,000/);
    assert.match(html, /\$1,005,000/);
    assert.match(html, /\$1,007,500/);
    assert.match(html, /\$967,200/);
    assert.match(html, /\$1,047,800/);
    assert.match(html, /Search criteria were not widened/);
    assert.match(html, /not a formal appraisal/i);
    assert.match(html, /TRREB/);
    assert.match(html, /VOW/);
    assert.match(html, /Powered by HouzzatPRO/);
    assert.doesNotMatch(html, /class="cover-photo"/);
    assert.doesNotMatch(html, /overflow:\s*hidden/);
    console.log("  -> PASS");
  }

  console.log("[2] Brand, logo, portrait, and comparable-count variants stay in one template...");
  {
    for (const theme of SAMPLE_THEME_IDS) {
      const dto = buildSamplePresentation(theme);
      const html = renderCmaPrintHtml(dto);
      assert.match(html, /Comparative Market Analysis/);
      assert.match(html, new RegExp(dto.brand.displayName.slice(0, 40)));
      assert.match(html, /class="price-card"/);
      assert.match(html, /class="spec-icon"/);
      assert.match(html, /class="col-id"/);
      assert.match(html, /10 Synthetic Court/);
      assert.match(html, /tr class="adjusted"/);
      if (theme === "missing-logo") assert.doesNotMatch(html, /class="logo"/);
      else assert.match(html, /class="logo"/);
      if (theme === "missing-portrait") assert.doesNotMatch(html, /class="portrait"/);
      else assert.match(html, /class="portrait"/);
      if (theme === "light") {
        const palette = reportPalette(dto.brand.primaryColor, dto.brand.secondaryColor);
        assert.notEqual(palette.accent.toLowerCase(), "#f4f1ea");
      }
      if (theme === "long-name") {
        assert.match(html, /overflow-wrap: anywhere/);
        assert.match(html, /Surrounding Communities/);
      }
    }
    const wide = renderCmaPrintHtml(buildSamplePresentation("horizontal-logo"));
    const square = renderCmaPrintHtml(buildSamplePresentation("square-logo"));
    const wideLogo = wide.match(/class="logo" src="([^"]+)"/)?.[1];
    const squareLogo = square.match(/class="logo" src="([^"]+)"/)?.[1];
    assert.ok(wideLogo && squareLogo);
    assert.notEqual(wideLogo, squareLogo);
    console.log("  -> PASS");
  }

  console.log("[3] Illustrated, empty, condo, and longer sets keep the approved sections...");
  {
    const illustrated = renderCmaPrintHtml(
      buildSamplePresentation("emerald", { illustrated: true }),
    );
    assert.match(illustrated, /class="cover-photo"/);
    assert.match(illustrated, /class="gallery-photo"/);
    assert.match(illustrated, /Demonstration photographs/);
    assert.match(illustrated, /not MLS photographs/);
    assert.match(illustrated, /Recorded sold price/);
    assert.match(illustrated, /Adjusted price/);
    const empty = renderCmaPrintHtml(
      buildSamplePresentation("charcoal", { soldCount: 0 }),
    );
    assert.match(empty, /No sold comparables were selected/);
    assert.doesNotMatch(empty, /class="cover-photo"/);
    const condo = renderCmaPrintHtml(
      buildSamplePresentation("navy", { propertyType: "CONDO_APT" }),
    );
    assert.match(condo, /Maint\. fee/);
    const many = renderCmaPrintHtml(
      buildSamplePresentation("burgundy", { soldCount: 8 }),
    );
    assert.match(many, /Sold 8/);
    assert.match(many, /8 Extra Court/);
    console.log("  -> PASS");
  }

  console.log("[4] A published revision stays ahead of a later draft...");
  {
    const subject = {
      version: 1 as const,
      mlsNumber: null,
      addressLine: "Frozen Court",
      unitNumber: null,
      city: "Stagingville",
      community: null,
      postalCode: null,
      propertyType: "DETACHED",
      beds: 4,
      baths: 3,
      sqft: 2200,
      livingAreaRange: null,
      parkingSpaces: 2,
      yearBuilt: 2001,
      taxes: null,
      maintenanceFee: null,
      listPrice: null,
      lat: 43.7,
      lng: -79.4,
    };
    const delivered = reportForPublicDelivery({
      subjectSnapshot: {
        ...subject,
        addressLine: "Live draft court",
        publishedRevision: {
          publishedAt: "2026-12-14T18:00:00.000Z",
          subject,
          selectedComps: { version: 1, items: [] },
          analysis: null,
          recommendedListPrice: 1_025_000,
          recommendationNote: "Frozen note",
          narrative: null,
        },
      },
      selectedComps: { version: 1, items: [{ changed: true }] },
      analysis: { changed: true },
      recommendedListPrice: 1,
      recommendationNote: "live",
      narrative: "live",
    });
    assert.equal(delivered.recommendedListPrice, 1_025_000);
    assert.equal(delivered.recommendationNote, "Frozen note");
    assert.equal(delivered.narrative, null);
    console.log("  -> PASS");
  }

  console.log("[5] PDF attachment planning fails closed, and staging email does not send...");
  {
    const ready = await planCmaPdfAttachment({
      attachPdf: true,
      render: async () => ({
        ok: true,
        filename: "cma.pdf",
        bytes: new TextEncoder().encode("%PDF-1.4 fixture"),
      }),
    });
    assert.equal(ready.attachment, "pdf");
    const broken = await planCmaPdfAttachment({
      attachPdf: true,
      render: async () => ({ ok: false, code: "RENDER_QUOTA" }),
    });
    assert.equal(broken.attachment, "unavailable");
    assert.equal(emailDeliveryDecision(broken, undefined).send, false);
    assert.equal(emailDeliveryDecision(broken, "link").send, true);
    assert.equal(
      (await planCmaPdfAttachment({
        attachPdf: false,
        render: async () => {
          throw new Error("renderer must not run for link-only");
        },
      })).attachment,
      "link-only",
    );
    const previous = process.env.STAGING_DATABASE_BRANCH_ID;
    process.env.STAGING_DATABASE_BRANCH_ID = CMA_STAGING_BRANCH_ID;
    const blocked = await sendRenderedEmail({
      to: "capture@example.test",
      rendered: {
        kind: "cma-share",
        subject: "Synthetic CMA",
        html: "<p>fixture</p>",
        text: "fixture",
      },
    });
    if (previous === undefined) delete process.env.STAGING_DATABASE_BRANCH_ID;
    else process.env.STAGING_DATABASE_BRANCH_ID = previous;
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.match(blocked.error, /disabled on staging/);
    const photoRoute = readFileSync(
      new URL("../../../src/app/api/cma/[token]/photos/[photoId]/route.ts", import.meta.url),
      "utf8",
    );
    assert.match(photoRoute, /Comparable MLS photos are not served here/);
    assert.match(photoRoute, /subjectPhotoKeyMatches/);
    const renderer = readFileSync(
      new URL("../../../src/lib/cma/browser-rendering-pdf.ts", import.meta.url),
      "utf8",
    );
    assert.match(renderer, /browser-rendering\/pdf/);
    assert.match(renderer, /format: "letter"/);
    console.log("  -> PASS");
  }

  console.log("\nUNIVERSAL CMA REPORT V1.0 — ALL TESTS PASSED\n");
}

run().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
