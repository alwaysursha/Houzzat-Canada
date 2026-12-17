/**
 * Portrait crop matches the Agent Mobile App framing.
 * A full-width circle keeps a 4:5 photograph inside the 1200×1600 frame.
 * Run: node --import tsx scripts/agent-portrait-crop-selftest.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { planEmailHeadshotCrop } from "@/lib/tenancy/branding-assets/email-headshot";
import {
  PORTRAIT_OUTPUT_HEIGHT,
  PORTRAIT_OUTPUT_WIDTH,
  canonicalPortraitCircleCrop,
  fittedImageBox,
  portraitDestRect,
  portraitFocusFromCircle,
} from "@/lib/tenancy/branding-assets/portrait-crop";

const sourceW = 1000;
const sourceH = 1250;
const box = fittedImageBox(sourceW, sourceH);
const fullWidth = {
  cx: box.left + box.drawnW / 2,
  cy: box.top + box.drawnH / 2,
  d: box.drawnW,
};
const focus = portraitFocusFromCircle(box, fullWidth);
const dest = portraitDestRect(sourceW, sourceH, focus);

assert.ok(dest.top >= -0.01, "top of a 4:5 portrait stays in frame");
assert.ok(dest.left >= -0.01, "left edge stays in frame");
assert.ok(dest.top + dest.height <= PORTRAIT_OUTPUT_HEIGHT + 0.01, "signature edge stays in frame");
assert.ok(dest.left + dest.width <= PORTRAIT_OUTPUT_WIDTH + 0.01, "full width maps to the output width");

const centerX = dest.left + focus.focusX * dest.width;
const centerY = dest.top + focus.focusY * dest.height;
assert.ok(Math.abs(centerX - PORTRAIT_OUTPUT_WIDTH / 2) < 0.01);
assert.ok(Math.abs(centerY - PORTRAIT_OUTPUT_HEIGHT / 2) < 0.01);

const route = readFileSync(
  "src/app/api/platform/v1/workspaces/[workspaceId]/owner-signature-profile/photo/route.ts",
  "utf8",
);
assert.equal(route.includes("form.get(\"userId\")"), false);
assert.equal(route.toLowerCase().includes("vanita"), false);
assert.match(route, /replaceOwnerSignaturePhoto/);
assert.match(route, /clearOwnerSignaturePhoto/);
assert.match(route, /runPlatformRouteWithOperator/);

const uploader = readFileSync(
  "src/components/agent/AgentPortraitFocusUploader.tsx",
  "utf8",
);
assert.match(uploader, /portraitDestRect/);
assert.match(uploader, /canonicalPortraitCircleCrop/);
assert.equal(uploader.toLowerCase().includes("vanita"), false);

function assertConfirmedCircle(
  sourceW: number,
  sourceH: number,
  focusX: number,
  focusY: number,
  focusW: number,
) {
  const box = fittedImageBox(sourceW, sourceH);
  const focus = portraitFocusFromCircle(box, {
    cx: box.left + focusX * box.drawnW,
    cy: box.top + focusY * box.drawnH,
    d: focusW * box.drawnW,
  });
  const dest = portraitDestRect(sourceW, sourceH, focus);
  const centerX = dest.left + focus.focusX * dest.width;
  const centerY = dest.top + focus.focusY * dest.height;
  assert.ok(Math.abs(centerX - PORTRAIT_OUTPUT_WIDTH / 2) < 0.05);
  assert.ok(Math.abs(centerY - PORTRAIT_OUTPUT_HEIGHT / 2) < 0.05);
  assert.ok(Math.abs(focus.focusW * dest.width - PORTRAIT_OUTPUT_WIDTH) < 0.05);
}

assertConfirmedCircle(1000, 1600, 0.5, 0.5, 0.72);
assertConfirmedCircle(1800, 1000, 0.5, 0.5, 0.5);
assertConfirmedCircle(1000, 1000, 0.5, 0.5, 0.8);
assertConfirmedCircle(1200, 1800, 0.32, 0.68, 0.4);

const emailPlan = planEmailHeadshotCrop({
  sourceWidth: PORTRAIT_OUTPUT_WIDTH,
  sourceHeight: PORTRAIT_OUTPUT_HEIGHT,
  ...canonicalPortraitCircleCrop(),
});
assert.equal(emailPlan.ok, true);
if (emailPlan.ok) {
  assert.equal(emailPlan.cropX, 0);
  assert.equal(emailPlan.padTop, 0);
  assert.equal(emailPlan.side, PORTRAIT_OUTPUT_WIDTH);
  assert.equal(
    emailPlan.cropY,
    (PORTRAIT_OUTPUT_HEIGHT - PORTRAIT_OUTPUT_WIDTH) / 2,
  );
}

console.log("agent-portrait-crop-selftest: ok");
