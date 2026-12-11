/**
 * Authenticated avatars never put a token in the URL.
 * Run from apps/pro-mobile:
 *   pnpm exec tsx --tsconfig tsconfig.runtime.json test/authenticated-avatar.test.ts
 */

import assert from "node:assert/strict";
import {
  PROFILE_PHOTO_PATH,
  avatarDataUri,
  classifyAvatarUrl,
  clearAuthenticatedAvatarCache,
  readAuthenticatedAvatar,
  rememberAuthenticatedAvatar,
  sniffAvatarMime,
} from "../src/lib/authenticated-avatar";

const staging = `http://127.0.0.1:3020${PROFILE_PHOTO_PATH}`;
const productionPhoto = `https://app.houzzatpro.com${PROFILE_PHOTO_PATH}`;
const cdn = "https://cdn.example.com/avatars/agent.jpg";
const productionOrigin = "https://app.houzzatpro.com";

assert.equal(
  classifyAvatarUrl({ url: cdn, devFlavor: true, allowedOrigin: productionOrigin }),
  "public",
);
assert.equal(
  classifyAvatarUrl({
    url: "https://app.houzzatpro.com/branding/portrait.jpg",
    devFlavor: true,
    allowedOrigin: productionOrigin,
  }),
  "public",
);
assert.equal(
  classifyAvatarUrl({ url: productionPhoto, devFlavor: true, allowedOrigin: productionOrigin }),
  "authenticated",
);
assert.equal(
  classifyAvatarUrl({ url: staging, devFlavor: true, allowedOrigin: productionOrigin }),
  "reject",
);
assert.equal(
  classifyAvatarUrl({
    url: "https://high-octane-staging-git-feature-high-octane-roya-f9a2c5-houzzat.vercel.app/api/mobile/v2/profile/photo",
    devFlavor: true,
    allowedOrigin: productionOrigin,
  }),
  "reject",
);
assert.equal(
  classifyAvatarUrl({
    url: `${productionPhoto}?access_token=secret`,
    devFlavor: true,
    allowedOrigin: productionOrigin,
  }),
  "reject",
);
assert.equal(
  classifyAvatarUrl({
    url: "https://user:secret@cdn.example.com/avatars/agent.jpg",
    devFlavor: true,
    allowedOrigin: productionOrigin,
  }),
  "reject",
);
assert.equal(
  classifyAvatarUrl({
    url: "https://cdn.example.com/avatars/agent.jpg#token",
    devFlavor: true,
    allowedOrigin: productionOrigin,
  }),
  "reject",
);
assert.equal(
  classifyAvatarUrl({ url: cdn, devFlavor: false, allowedOrigin: "https://app.houzzatpro.com" }),
  "public",
);
assert.equal(
  classifyAvatarUrl({ url: productionPhoto, devFlavor: false, allowedOrigin: "https://app.houzzatpro.com" }),
  "authenticated",
);
assert.equal(
  classifyAvatarUrl({ url: staging, devFlavor: false, allowedOrigin: "https://app.houzzatpro.com" }),
  "reject",
);

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const mime = sniffAvatarMime(png);
assert.equal(mime, "image/png");
const uri = avatarDataUri(png, mime ?? "image/png");
assert.equal(uri.startsWith("data:image/png;base64,"), true);
assert.equal(uri.includes("Bearer"), false);
assert.equal(uri.includes("http"), false);

const started = 0;
clearAuthenticatedAvatarCache();
const generationAfterClear = readAuthenticatedAvatar({
  userId: "user-a",
  workspaceId: "ws-a",
  revision: 0,
});
assert.equal(generationAfterClear, null);
const stored = rememberAuthenticatedAvatar({
  userId: "user-a",
  workspaceId: "ws-a",
  revision: 1,
  startedGeneration: started + 1,
  dataUri: uri,
});
assert.equal(stored, uri);
assert.equal(
  readAuthenticatedAvatar({ userId: "user-b", workspaceId: "ws-a", revision: 1 }),
  null,
);
assert.equal(
  readAuthenticatedAvatar({ userId: "user-a", workspaceId: "ws-b", revision: 1 }),
  null,
);
assert.equal(
  readAuthenticatedAvatar({ userId: "user-a", workspaceId: "ws-a", revision: 1 }),
  uri,
);
clearAuthenticatedAvatarCache();
assert.equal(
  readAuthenticatedAvatar({ userId: "user-a", workspaceId: "ws-a", revision: 1 }),
  null,
);

console.log("authenticated-avatar-ok");
