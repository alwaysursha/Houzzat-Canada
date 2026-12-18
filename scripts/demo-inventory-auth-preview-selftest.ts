import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createCaptureIntent } from "@/lib/auth/capture-intent";
import { syntheticDemoAuthPreviewAllowed } from "@/lib/listings/demo/auth-preview";
import { openSyntheticDemoSignInPreview } from "@/lib/listings/demo/auth-preview-client";

const HOST = "bruce-bell.houzzatpro.com";
const NOW = Date.parse("2026-12-17T00:00:00.000Z");

function read(path: string): string {
  return readFileSync(path, "utf8");
}

function testPreviewFollowsInventoryMode() {
  const workspaceId = "cmxqykqo9004d08jvm7h61jbx";
  assert.equal(
    syntheticDemoAuthPreviewAllowed({
      mode: "DEMO",
      workspaceId,
      mlsNumber: "DEMO-001",
    }),
    true,
  );
  assert.equal(
    syntheticDemoAuthPreviewAllowed({
      mode: "DEMO",
      workspaceId,
      mlsNumber: "demo-100",
    }),
    true,
  );
  assert.equal(
    syntheticDemoAuthPreviewAllowed({
      mode: "NONE",
      workspaceId,
      mlsNumber: "DEMO-001",
    }),
    false,
  );
  assert.equal(
    syntheticDemoAuthPreviewAllowed({
      mode: "LIVE_MLS",
      workspaceId,
      mlsNumber: "DEMO-001",
    }),
    false,
  );
  assert.equal(
    syntheticDemoAuthPreviewAllowed({
      mode: "DEMO",
      workspaceId: "",
      mlsNumber: "DEMO-001",
    }),
    false,
  );
  assert.equal(
    syntheticDemoAuthPreviewAllowed({
      mode: "DEMO",
      workspaceId,
      mlsNumber: "DEMO-101",
    }),
    false,
  );
  assert.equal(
    syntheticDemoAuthPreviewAllowed({
      mode: "DEMO",
      workspaceId,
      mlsNumber: "W1234567",
    }),
    false,
  );
  assert.equal(
    syntheticDemoAuthPreviewAllowed({
      mode: "DEMO",
      workspaceId,
      mlsNumber: "FSBO-TOR01",
    }),
    false,
  );
}

async function testPopupOpensOnlyAfterLiveConfirmation() {
  let opened = 0;
  let confirms = 0;
  const allowed = await openSyntheticDemoSignInPreview({
    mlsNumber: "DEMO-001",
    callbackUrl: "/listing/100-mapleview-drive/DEMO-001",
    openAuth() {
      opened += 1;
    },
    confirm: async () => {
      confirms += 1;
      return true;
    },
  });
  assert.equal(allowed, true);
  assert.equal(opened, 1);
  assert.equal(confirms, 1);

  opened = 0;
  const refused = await openSyntheticDemoSignInPreview({
    mlsNumber: "DEMO-001",
    callbackUrl: "/listing/100-mapleview-drive/DEMO-001",
    openAuth() {
      opened += 1;
    },
    confirm: async () => false,
  });
  assert.equal(refused, false);
  assert.equal(opened, 0);

  opened = 0;
  const failed = await openSyntheticDemoSignInPreview({
    mlsNumber: "DEMO-001",
    callbackUrl: "/listing/100-mapleview-drive/DEMO-001",
    openAuth() {
      opened += 1;
    },
    confirm: async () => {
      throw new Error("mode unread");
    },
  });
  assert.equal(failed, false);
  assert.equal(opened, 0);

  let realConfirms = 0;
  const real = await openSyntheticDemoSignInPreview({
    mlsNumber: "W1234567",
    callbackUrl: "/listing/1/W1234567",
    openAuth() {
      opened += 1;
    },
    confirm: async () => {
      realConfirms += 1;
      return true;
    },
  });
  assert.equal(real, false);
  assert.equal(realConfirms, 0);
  assert.equal(opened, 0);
}

function testRealMlsValidationUnchanged() {
  const capture = read("src/lib/auth/capture-intent.ts");
  assert.match(capture, /\/\^\[A-Z0-9\]\{3,32\}\$\//);
  for (const type of ["SAVE_LISTING", "PROPERTY_WATCH"] as const) {
    const demo = createCaptureIntent(
      {
        type,
        callbackPath: "/listing/100-mapleview-drive/DEMO-001",
        mlsNumber: "DEMO-001",
      },
      { host: HOST, now: NOW },
    );
    assert.deepEqual(demo, { ok: false, reason: "invalid" });
  }
  const real = createCaptureIntent(
    {
      type: "SAVE_LISTING",
      callbackPath: "/listing/12-main-st/W1234567",
      mlsNumber: "w1234567",
    },
    { host: HOST, now: NOW },
  );
  assert.equal(real.ok, true);
  if (real.ok && real.intent.type === "SAVE_LISTING") {
    assert.equal(real.intent.mlsNumber, "W1234567");
  } else {
    assert.fail("real MLS save intent was rejected");
  }
}

function testGuestControlsDoNotPersist() {
  const save = read("src/components/account/useSavedListingToggle.ts");
  const watch = read("src/components/account/useWatchListingToggle.ts");
  for (const source of [save, watch]) {
    const guestStart = source.indexOf("if (!signedIn)");
    const signedGuard = source.indexOf("if (isSyntheticDemoListing({ mlsNumber })) return;");
    const guest = source.slice(guestStart, signedGuard);
    assert.match(guest, /openSyntheticDemoSignInPreview/);
    assert.equal(guest.includes("fetch("), false);
    assert.equal(guest.includes("savedListing"), false);
    assert.equal(guest.includes("property-monitors"), false);
    assert.ok(signedGuard !== -1);
  }
  const saveBody = save.slice(save.indexOf("const toggle"));
  assert.ok(
    saveBody.indexOf("if (isSyntheticDemoListing({ mlsNumber })) return;") <
      saveBody.indexOf('fetch("/api/saved-listings"'),
  );
  const watchBody = watch.slice(watch.indexOf("const toggle"));
  assert.ok(
    watchBody.indexOf("if (isSyntheticDemoListing({ mlsNumber })) return;") <
      watchBody.indexOf('fetch("/api/account/property-monitors"'),
  );
}

function testWriteRoutesRefuseDemoIdentifiers() {
  const saved = read("src/app/api/saved-listings/route.ts");
  const savedPost = saved.slice(saved.indexOf("export async function POST"));
  assert.ok(
    savedPost.indexOf("isSyntheticDemoListing") <
      savedPost.indexOf("savedListing.upsert"),
  );
  assert.ok(
    savedPost.indexOf("isSyntheticDemoListing") <
      savedPost.indexOf("recordActivityEvent"),
  );
  assert.ok(
    savedPost.indexOf("isSyntheticDemoListing") <
      savedPost.indexOf("scheduleRegistrationEngaged"),
  );

  const watch = read("src/app/api/account/property-monitors/route.ts");
  const watchPost = watch.slice(watch.indexOf("export async function POST"));
  assert.ok(
    watchPost.indexOf("isSyntheticDemoListing") <
      watchPost.indexOf("propertyMonitor.upsert"),
  );
  assert.ok(
    watchPost.indexOf("isSyntheticDemoListing") <
      watchPost.indexOf("recordActivityEvent"),
  );
  assert.ok(
    watchPost.indexOf("isSyntheticDemoListing") <
      watchPost.indexOf("scheduleAssignedAgentAwareness"),
  );

  const mobile = read("src/lib/mobile/v2/saved-listings.ts");
  const mobileSave = mobile.slice(mobile.indexOf("export async function saveListingForUser"));
  assert.ok(
    mobileSave.indexOf("isSyntheticDemoListing") <
      mobileSave.indexOf("savedListing.upsert"),
  );
  assert.ok(
    mobileSave.indexOf("isSyntheticDemoListing") <
      mobileSave.indexOf("recordActivityEvent"),
  );

  const leads = read("src/app/api/leads/route.ts");
  assert.match(leads, /DEMO_MLS_PREFIX/);
  assert.match(leads, /does not accept inquiries/);
}

function testPreviewRouteReadsModeAndStoresNothing() {
  const route = read("src/app/api/listings/demo-auth-preview/route.ts");
  assert.match(route, /readWorkspaceListingInventoryMode/);
  assert.match(route, /syntheticDemoAuthPreviewAllowed/);
  assert.match(route, /private, no-store/);
  assert.equal(route.includes("savedListing"), false);
  assert.equal(route.includes("propertyMonitor"), false);
  assert.equal(route.includes("recordActivityEvent"), false);
  assert.equal(route.includes("proptx"), false);
  assert.equal(route.includes("prisma"), false);
  const client = read("src/lib/listings/demo/auth-preview-client.ts");
  assert.equal(client.includes("demoListingByNumber"), false);
  assert.equal(client.includes("saveCaptureIntent"), false);
  assert.match(client, /cache: "no-store"/);
}

async function main() {
  testPreviewFollowsInventoryMode();
  await testPopupOpensOnlyAfterLiveConfirmation();
  testRealMlsValidationUnchanged();
  testGuestControlsDoNotPersist();
  testWriteRoutesRefuseDemoIdentifiers();
  testPreviewRouteReadsModeAndStoresNothing();
  console.log("demo inventory auth preview selftest passed");
}

void main();
