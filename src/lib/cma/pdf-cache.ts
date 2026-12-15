/**
 * Revision-scoped PDF bytes. A newer report timestamp is a different key.
 * Failures are not cached, so a later renderer recovery can succeed.
 * This module does not call the rendering provider.
 */

export type CachedPdf = {
  bytes: Uint8Array;
  filename: string;
  contentType: "application/pdf";
};

const cache = new Map<string, CachedPdf>();
const MAX_ENTRIES = 8;

export function cmaPdfCacheKey(reportId: string, updatedAtMs: number): string {
  return `${reportId}:${updatedAtMs}:universal-v1`;
}

export function clearCmaPdfCache(): void {
  cache.clear();
}

export function readCmaPdfCache(key: string): CachedPdf | null {
  return cache.get(key) ?? null;
}

export function storeCmaPdfCache(key: string, value: CachedPdf): void {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, value);
}

export async function renderCachedPdf(
  key: string,
  render: () => Promise<CachedPdf | null>,
): Promise<CachedPdf | null> {
  const hit = cache.get(key);
  if (hit) return hit;
  const rendered = await render();
  if (!rendered || rendered.bytes.byteLength < 5) return null;
  const header = new TextDecoder().decode(rendered.bytes.subarray(0, 5));
  if (header !== "%PDF-") return null;
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, rendered);
  return rendered;
}
