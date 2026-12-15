/**
 * Boundary, photo, share, and PDF attachment contracts.
 * Synthetic PDF bytes only. The rendering provider is not called.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { boundaryNote, pointInPolygon, polygonBBox, searchBox } from "../../../src/lib/cma/geo-boundary.ts";
import {
  buildSubjectPhotoKey,
  orderSubjectPhotos,
  prepareSubjectJpeg,
  stripJpegExif,
  subjectPhotoKeyMatches,
} from "../../../src/lib/cma/subject-photo.ts";
import { clearCmaPdfCache, cmaPdfCacheKey, renderCachedPdf } from "../../../src/lib/cma/pdf-cache.ts";
import { emailDeliveryDecision, planCmaPdfAttachment } from "../../../src/lib/cma/pdf-attachment.ts";
import { reportForPublicDelivery } from "../../../src/lib/cma/published-revision.ts";
import { shareLinkState, isPublicCmaSharePath } from "../../../src/lib/cma/share-access.ts";
import { cmaStudioApiBase } from "../src/lib/cma-studio-api.ts";
import { applyNativeVariant } from "../src/lib/variant-flags.ts";

const ring = [
  { lng: -79.4, lat: 43.64 },
  { lng: -79.38, lat: 43.64 },
  { lng: -79.38, lat: 43.66 },
  { lng: -79.4, lat: 43.66 },
];
assert.equal(pointInPolygon(43.65, -79.39, ring), true);
assert.equal(pointInPolygon(43.7, -79.39, ring), false);
const box = polygonBBox(ring);
assert.ok(box);
assert.equal(box.south, 43.64);
assert.equal(searchBox({ boundary: { mode: "polygon", ring: ring.slice(0, 2) }, lat: 0, lng: 0, radiusKm: 1 }).error !== undefined, true);

const note = boundaryNote({ polygon: true, stage: 2, maxKm: 6, maxSoldAgeDays: 180 });
assert.match(note, /same drawn boundary/);
assert.equal(note.includes("6 km"), false);

const jpeg = Uint8Array.from([
  0xff, 0xd8,
  0xff, 0xe1, 0x00, 0x0a,
  0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x47, 0x50,
  0xff, 0xda, 0x00, 0x02,
  0x00,
  0xff, 0xd9,
]);
const stripped = stripJpegExif(jpeg);
assert.ok(stripped);
assert.equal(new TextDecoder().decode(stripped).includes("Exif"), false);
assert.equal(prepareSubjectJpeg(jpeg).ok, true);
const otherWorkspace = buildSubjectPhotoKey({
  workspaceId: "workspace1",
  reportId: "report1234",
  photoId: "photo12345",
});
assert.equal(
  subjectPhotoKeyMatches({
    objectKey: otherWorkspace ?? "",
    workspaceId: "workspace2",
    reportId: "report1234",
    photoId: "photo12345",
  }),
  false,
);

const photos = [
  { id: "photo-aaa", objectKey: "k", width: 10, height: 10, cover: true },
  { id: "photo-bbb", objectKey: "k2", width: 10, height: 10, cover: false },
];
const ordered = orderSubjectPhotos(photos, ["photo-bbb", "photo-aaa"], "photo-bbb");
assert.equal(ordered?.[0]?.cover, true);
assert.equal(orderSubjectPhotos(photos, ["photo-aaa"], "photo-aaa"), null);

const now = new Date("2026-06-01T00:00:00.000Z");
assert.equal(shareLinkState({ revokedAt: now, shareExpiresAt: null, now }), "revoked");
assert.equal(
  shareLinkState({ revokedAt: null, shareExpiresAt: "2026-01-01T00:00:00.000Z", now }),
  "expired",
);
assert.equal(shareLinkState({ revokedAt: null, shareExpiresAt: null, now }), "open");
assert.equal(isPublicCmaSharePath("/cma/cmxmqyjdb000002lrdpmvc81l"), true);
assert.equal(isPublicCmaSharePath("/cma/cmxmqyjdb000002lrdpmvc81l?open=1"), true);
assert.equal(isPublicCmaSharePath("/agent/cma/studio"), false);
assert.equal(isPublicCmaSharePath("/cma"), false);
const agentStudio = readFileSync(
  new URL("../../../src/app/api/agent/cma/studio/[id]/route.ts", import.meta.url),
  "utf8",
);
assert.equal(agentStudio.includes("shareLinkState"), false);
const publicPhoto = readFileSync(
  new URL("../../../src/app/api/cma/[token]/photos/[photoId]/route.ts", import.meta.url),
  "utf8",
);
assert.equal(publicPhoto.includes("findAdvancedComps"), false);
const refused = emailDeliveryDecision({ attachment: "unavailable", code: "RENDER_ACCOUNT" }, "none");
assert.equal(refused.send, false);
if (!refused.send) assert.match(refused.error, /could not be generated/);
const fallback = emailDeliveryDecision({ attachment: "unavailable", code: "RENDER_ACCOUNT" }, "link");
assert.equal(fallback.send, true);
const productionApi = cmaStudioApiBase("https://app.houzzatpro.com");
assert.equal(productionApi.ok, true);
if (productionApi.ok) {
  assert.equal(productionApi.base, "https://app.houzzatpro.com/api/mobile/v2");
}
applyNativeVariant({
  devFlavor: true,
  perfLogs: false,
  appName: "HouzzatPRO",
  stagingWebOrigin: "",
});
const testApi = cmaStudioApiBase("http://10.0.2.2:3456");
assert.equal(testApi.ok && testApi.base, "http://10.0.2.2:3456/api/mobile/v2");
const stagingHost = cmaStudioApiBase(
  "https://houzzat-vercel-test-git-feat-cma-studio-v2-houzzat.vercel.app",
);
assert.equal(stagingHost.ok, false);
applyNativeVariant({
  devFlavor: false,
  perfLogs: false,
  appName: "HouzzatPRO",
  stagingWebOrigin: "",
});
const live = {
  subjectSnapshot: { version: 1 },
  selectedComps: { version: 1, items: [] },
  analysis: null,
  recommendedListPrice: 900000,
  recommendationNote: "live",
  narrative: "live",
};
assert.equal(reportForPublicDelivery(live).recommendationNote, "live");
const delivered = reportForPublicDelivery({
  ...live,
  subjectSnapshot: {
    version: 1,
    mlsNumber: null,
    addressLine: "1 King St",
    unitNumber: null,
    city: "Toronto",
    community: null,
    postalCode: null,
    propertyType: "DETACHED",
    beds: null,
    baths: null,
    sqft: null,
    livingAreaRange: null,
    parkingSpaces: null,
    yearBuilt: null,
    taxes: null,
    maintenanceFee: null,
    listPrice: null,
    lat: 43.65,
    lng: -79.38,
    publishedRevision: {
      publishedAt: "2026-01-01T00:00:00.000Z",
      subject: {
        version: 1,
        mlsNumber: null,
        addressLine: "1 King St",
        unitNumber: null,
        city: "Toronto",
        community: null,
        postalCode: null,
        propertyType: "DETACHED",
        beds: null,
        baths: null,
        sqft: null,
        livingAreaRange: null,
        parkingSpaces: null,
        yearBuilt: null,
        taxes: null,
        maintenanceFee: null,
        listPrice: null,
        lat: 43.65,
        lng: -79.38,
      },
      selectedComps: { version: 1, items: [{ mlsNumber: "SOLD1" }] },
      analysis: null,
      recommendedListPrice: 800000,
      recommendationNote: "delivered",
      narrative: "delivered",
    },
  },
  recommendationNote: "edited later",
  recommendedListPrice: 950000,
});
assert.equal(delivered.recommendationNote, "delivered");
assert.equal(delivered.recommendedListPrice, 800000);

async function main() {
  clearCmaPdfCache();
let calls = 0;
const key = cmaPdfCacheKey("report", 10);
const first = await renderCachedPdf(key, async () => {
  calls += 1;
  return { bytes: Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]), filename: "cma.pdf", contentType: "application/pdf" };
});
const second = await renderCachedPdf(key, async () => {
  calls += 1;
  return null;
});
assert.equal(calls, 1);
assert.equal(first?.filename, second?.filename);
const other = cmaPdfCacheKey("report", 11);
const missed = await renderCachedPdf(other, async () => null);
assert.equal(missed, null);

let renderCalls = 0;
const linkOnly = await planCmaPdfAttachment({
  attachPdf: false,
  render: async () => {
    renderCalls += 1;
    return { ok: false, code: "RENDER_ACCOUNT" };
  },
});
assert.equal(linkOnly.attachment, "link-only");
assert.equal(renderCalls, 0);
const unavailable = await planCmaPdfAttachment({
  attachPdf: true,
  render: async () => ({ ok: false, code: "RENDER_ACCOUNT" }),
});
assert.equal(unavailable.attachment, "unavailable");
  if (unavailable.attachment === "unavailable") assert.equal(unavailable.code, "RENDER_ACCOUNT");
}

void main().then(() => {
  console.log("cma-studio-boundary: ok");
});
