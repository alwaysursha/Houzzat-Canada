/**
 * Profile photo display.
 * Public HTTPS avatars stay direct image URLs.
 * The private photo endpoint is fetched with the existing bearer client
 * and shown from a data URI. The token is never placed in a URL.
 */

import { PRODUCTION_WEB_ORIGIN, resolveMobileApiBase } from "./mobile-api-base";

export const PROFILE_PHOTO_PATH = "/api/mobile/v2/profile/photo";

export type AvatarClass = "public" | "authenticated" | "reject";

type CacheSlot = {
  generation: number;
  identity: string;
  revision: number;
  dataUri: string;
};

let generation = 0;
let slot: CacheSlot | null = null;

export function avatarIdentity(userId: string, workspaceId: string): string {
  return `${userId}\n${workspaceId}`;
}

/** React Native's URL.username and URL.password throw "not implemented". */
function hasEmbeddedSecret(raw: string): boolean {
  const hashAt = raw.indexOf("#");
  if (hashAt >= 0 && raw.slice(hashAt + 1) !== "") return true;
  const scheme = raw.indexOf("://");
  if (scheme < 0) return false;
  const afterScheme = raw.slice(scheme + 3);
  const end = afterScheme.search(/[/?#]/);
  const authority = end >= 0 ? afterScheme.slice(0, end) : afterScheme;
  return authority.includes("@");
}

export function classifyAvatarUrl(input: {
  url: string | null | undefined;
  devFlavor: boolean;
  allowedOrigin: string | null;
}): AvatarClass {
  try {
    return classifyAvatarUrlInner(input);
  } catch {
    return "reject";
  }
}

function classifyAvatarUrlInner(input: {
  url: string | null | undefined;
  devFlavor: boolean;
  allowedOrigin: string | null;
}): AvatarClass {
  const raw = input.url?.trim() ?? "";
  if (!raw) return "reject";
  if (hasEmbeddedSecret(raw)) return "reject";
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return "reject";
  }
  const params = new URLSearchParams(parsed.search);
  for (const key of params.keys()) {
    if (/token|authorization|secret/i.test(key)) return "reject";
  }
  const origin = `${parsed.protocol}//${parsed.host}`;
  const privatePhoto = parsed.pathname === PROFILE_PHOTO_PATH;
  if (privatePhoto) {
    if (parsed.search) return "reject";
    if (!input.allowedOrigin || origin !== input.allowedOrigin) return "reject";
    return "authenticated";
  }
  if (parsed.protocol !== "https:") return "reject";
  return "public";
}

export function currentAvatarAllowance(input: {
  devFlavor: boolean;
  configuredOrigin?: string | null;
}): { devFlavor: boolean; allowedOrigin: string | null } {
  const decision = resolveMobileApiBase(input);
  return {
    devFlavor: input.devFlavor,
    allowedOrigin: decision.ok ? decision.webOrigin : null,
  };
}

export function sniffAvatarMime(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export function avatarDataUri(bytes: Uint8Array, mime: string): string {
  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

export function cacheGeneration(): number {
  return generation;
}

export function readAuthenticatedAvatar(input: {
  userId: string;
  workspaceId: string;
  revision: number;
}): string | null {
  if (!slot) return null;
  if (slot.generation !== generation) return null;
  if (slot.identity !== avatarIdentity(input.userId, input.workspaceId)) return null;
  if (slot.revision !== input.revision) return null;
  return slot.dataUri;
}

export function rememberAuthenticatedAvatar(input: {
  userId: string;
  workspaceId: string;
  revision: number;
  startedGeneration: number;
  dataUri: string;
}): string | null {
  if (input.startedGeneration !== generation) return null;
  if (input.dataUri.includes("Bearer") || input.dataUri.includes("://")) return null;
  slot = {
    generation,
    identity: avatarIdentity(input.userId, input.workspaceId),
    revision: input.revision,
    dataUri: input.dataUri,
  };
  return slot.dataUri;
}

export function clearAuthenticatedAvatarCache(): void {
  generation += 1;
  slot = null;
}

function bytesToBase64(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const parts: string[] = [];
  let chunk = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0;
    const second = index + 1 < bytes.length ? bytes[index + 1] ?? 0 : 0;
    const third = index + 2 < bytes.length ? bytes[index + 2] ?? 0 : 0;
    const triple = (first << 16) | (second << 8) | third;
    chunk += alphabet[(triple >> 18) & 63];
    chunk += alphabet[(triple >> 12) & 63];
    chunk += index + 1 < bytes.length ? alphabet[(triple >> 6) & 63] : "=";
    chunk += index + 2 < bytes.length ? alphabet[triple & 63] : "=";
    if (chunk.length >= 8192) {
      parts.push(chunk);
      chunk = "";
    }
  }
  if (chunk.length > 0) parts.push(chunk);
  return parts.join("");
}

export const PRODUCTION_AVATAR_ORIGIN = PRODUCTION_WEB_ORIGIN;
