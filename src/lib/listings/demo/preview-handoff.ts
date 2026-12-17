/**
 * Short-lived handoff from Master Admin to the workspace hostname.
 * The tenant host exchanges it for the existing httpOnly preview cookie.
 * The token is not itself the browsing credential.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const DEMO_PREVIEW_HANDOFF_TTL_SEC = 120;
const VERSION = "v1";

function sign(workspaceId: string, exp: number, secret: string): string {
  return createHmac("sha256", secret)
    .update(`demo-preview|${workspaceId}|${exp}`)
    .digest("base64url");
}

export function signDemoPreviewHandoff(input: {
  workspaceId: string;
  secret: string;
  nowMs?: number;
  ttlSec?: number;
}): string {
  const exp = Math.floor((input.nowMs ?? Date.now()) / 1000) + (input.ttlSec ?? DEMO_PREVIEW_HANDOFF_TTL_SEC);
  return [VERSION, input.workspaceId, String(exp), sign(input.workspaceId, exp, input.secret)].join(".");
}

export function verifyDemoPreviewHandoff(
  token: string | null | undefined,
  secret: string,
  nowMs = Date.now(),
): { workspaceId: string } | null {
  if (!token?.trim() || !secret) return null;
  const [version, workspaceId, expRaw, sig] = token.split(".");
  if (version !== VERSION || !workspaceId || !expRaw || !sig) return null;
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp * 1000 < nowMs) return null;
  const expected = sign(workspaceId, exp, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { workspaceId };
}
