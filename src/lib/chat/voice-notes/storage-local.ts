/**
 * Development and test storage for private chat media.
 * Production requests use the R2 helpers in storage.ts and never read this tree
 * as a deployment asset. Object keys stay tenant-scoped by their callers.
 */

import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

function localFilePath(root: string, objectKey: string): string {
  // The key is runtime data under private/chat-media, not a project file.
  return path.join(/* turbopackIgnore: true */ root, objectKey);
}

export async function putLocalChatMedia(
  root: string,
  objectKey: string,
  bytes: Uint8Array,
): Promise<void> {
  const full = localFilePath(root, objectKey);
  await mkdir(/* turbopackIgnore: true */ path.dirname(full), { recursive: true });
  await writeFile(/* turbopackIgnore: true */ full, bytes);
}

export async function getLocalChatMedia(
  root: string,
  objectKey: string,
): Promise<Uint8Array | null> {
  try {
    return await readFile(/* turbopackIgnore: true */ localFilePath(root, objectKey));
  } catch {
    return null;
  }
}

export async function deleteLocalChatMedia(root: string, objectKey: string): Promise<void> {
  try {
    await unlink(/* turbopackIgnore: true */ localFilePath(root, objectKey));
  } catch {
    // best-effort cleanup
  }
}
