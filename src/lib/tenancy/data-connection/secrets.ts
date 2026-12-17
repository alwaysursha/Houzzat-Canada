/**
 * Workspace-scoped credential encryption.
 * The database stores ciphertext only. Callers persist an opaque credentialRef.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const WORKSPACE_SECRET_REF_PREFIX = "workspace-secret:";

export type WorkspaceConnectionCredentials = {
  endpointUrl?: string;
  tokenId?: string;
  bearerToken?: string;
  apiKey?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
};

const SECRET_KEYS = [
  "bearerToken",
  "apiKey",
  "oauthClientSecret",
] as const satisfies readonly (keyof WorkspaceConnectionCredentials)[];

export function workspaceSecretRef(connectionId: string): string {
  return `${WORKSPACE_SECRET_REF_PREFIX}${connectionId}`;
}

export function encryptionKeyFromSecret(secret: string): Buffer {
  return createHash("sha256").update(secret, "utf8").digest();
}

export function requireConnectionEncryptionKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const secret = env.WORKSPACE_CONNECTION_SECRET_KEY?.trim();
  if (!secret) {
    throw new Error("WORKSPACE_CONNECTION_SECRET_KEY is required to store connection credentials");
  }
  return encryptionKeyFromSecret(secret);
}

export function encryptConnectionCredentials(
  credentials: WorkspaceConnectionCredentials,
  key: Buffer,
): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(stripEmpty(credentials)), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptConnectionCredentials(
  ciphertext: string,
  key: Buffer,
): WorkspaceConnectionCredentials {
  const [ivPart, tagPart, bodyPart] = ciphertext.split(".");
  if (!ivPart || !tagPart || !bodyPart) {
    throw new Error("Connection credential payload is unreadable");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivPart, "base64url"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(bodyPart, "base64url")),
    decipher.final(),
  ]).toString("utf8");
  const parsed = JSON.parse(plaintext) as WorkspaceConnectionCredentials;
  return stripEmpty(parsed);
}

export function redactConnectionCredentials<T extends object>(value: T): T {
  if (!value || typeof value !== "object") return value;
  const copy = { ...value } as Record<string, unknown>;
  for (const key of SECRET_KEYS) {
    if (key in copy) copy[key] = "[redacted]";
  }
  return copy as T;
}

function stripEmpty(credentials: WorkspaceConnectionCredentials): WorkspaceConnectionCredentials {
  const next: WorkspaceConnectionCredentials = {};
  for (const [key, raw] of Object.entries(credentials) as Array<[keyof WorkspaceConnectionCredentials, string | undefined]>) {
    const value = raw?.trim();
    if (value) next[key] = value;
  }
  return next;
}
