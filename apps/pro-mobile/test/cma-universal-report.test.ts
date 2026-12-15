/**
 * Universal CMA report: one template, separated sold statistics,
 * and branding that follows the supplied colours.
 */

import assert from "node:assert/strict";
import { renderCmaPrintHtml } from "../../../src/lib/cma/print-html.ts";
import { reportPalette } from "../../../src/lib/cma/report-theme.ts";
import {
  SAMPLE_THEME_IDS,
  buildSamplePresentation,
} from "../../../src/lib/cma/sample-report.ts";

function run() {
  console.log("\n=== UNIVERSAL CMA REPORT ===\n");

  console.log("[1] Synthetic sold evidence keeps actual and adjusted prices apart...");
  {
    const dto = buildSamplePresentation("emerald");
    assert.equal(dto.analysis?.medianSoldPrice, 1_005_000);
    assert.equal(dto.analysis?.actualLow, 960_000);
    assert.equal(dto.analysis?.actualHigh, 1_050_000);
    assert.equal(dto.analysis?.adjustedMedian, 1_007_500);
    assert.equal(dto.analysis?.adjustedLow, 950_000);
    assert.equal(dto.analysis?.adjustedHigh, 1_065_000);
    assert.equal(dto.analysis?.indicatedLow, 967_200);
    assert.equal(dto.analysis?.indicatedHigh, 1_047_800);
    assert.equal(dto.analysis?.searchWidened, false);
    const html = renderCmaPrintHtml(dto);
    assert.match(html, /\$1,005,000/);
    assert.match(html, /\$1,007,500/);
    assert.match(html, /\$1,025,000/);
    assert.match(html, /Search criteria were not widened/);
    assert.doesNotMatch(html, /search criteria were widened/i);
    assert.match(html, /not a formal appraisal/i);
    assert.match(html, /data:image\/png/);
    assert.match(html, /class="logo"/);
    assert.match(html, /class="portrait"/);
    console.log("  -> PASS");
  }

  console.log("[2] The same document adapts to each synthetic brand...");
  {
    for (const theme of SAMPLE_THEME_IDS) {
      const dto = buildSamplePresentation(theme);
      const html = renderCmaPrintHtml(dto);
      assert.match(html, new RegExp(dto.brand.displayName.slice(0, 24)));
      assert.match(html, /Comparative Market Analysis/);
      if (theme === "missing-logo") assert.doesNotMatch(html, /class="logo"/);
      if (theme === "missing-portrait") assert.doesNotMatch(html, /class="portrait"/);
      if (theme === "light") {
        const palette = reportPalette(dto.brand.primaryColor, dto.brand.secondaryColor);
        assert.notEqual(palette.accent.toLowerCase(), "#f4f1ea");
      }
    }
    console.log("  -> PASS");
  }

  console.log("[3] Empty, condo, and longer comparable sets stay in the template...");
  {
    const empty = renderCmaPrintHtml(
      buildSamplePresentation("charcoal", { soldCount: 0 }),
    );
    assert.match(empty, /No sold comparables were selected/);
    const condo = renderCmaPrintHtml(
      buildSamplePresentation("navy", { propertyType: "CONDO_APT" }),
    );
    assert.match(condo, /Maint\. fee/);
    const many = renderCmaPrintHtml(
      buildSamplePresentation("burgundy", { soldCount: 8 }),
    );
    assert.match(many, /Sold 8/);
    const photos = renderCmaPrintHtml(
      buildSamplePresentation("royal", {
        photos: [
          "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'/%3E",
          "data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'/%3E",
        ],
      }),
    );
    assert.match(photos, /cover-photo/);
    assert.match(photos, /gallery-photo/);
    const plain = renderCmaPrintHtml(buildSamplePresentation("emerald"));
    assert.doesNotMatch(plain, /class="cover-photo"/);
    const illustrated = renderCmaPrintHtml(
      buildSamplePresentation("emerald", { illustrated: true }),
    );
    assert.match(illustrated, /class="cover-photo"/);
    assert.match(illustrated, /class="gallery-photo"/);
    assert.match(illustrated, /Demonstration photographs/);
    assert.match(illustrated, /not MLS photographs/);
    console.log("  -> PASS");
  }

  console.log("\nUNIVERSAL CMA REPORT — ALL TESTS PASSED\n");
}

run();
