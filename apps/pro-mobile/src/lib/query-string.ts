/**
 * Hermes/RN-safe query string builder.
 * React Native's URLSearchParams only implements append — not set/get/has.
 */

export function buildQueryString(
  entries: Record<string, string | number | boolean | undefined | null>,
): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(entries)) {
    if (value === undefined || value === null || value === "") continue;
    parts.push(
      `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`,
    );
  }
  return parts.join("&");
}

export function withQuery(
  path: string,
  entries: Record<string, string | number | boolean | undefined | null>,
): string {
  const qs = buildQueryString(entries);
  return qs ? `${path}?${qs}` : path;
}

function decodeQueryComponent(value: string): string | null {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return null;
  }
}

/**
 * First decoded value for a query key.
 * Hermes URLSearchParams.get throws, so notification routing must not call it.
 * A malformed percent-encoded pair is skipped. An empty value is returned as "".
 */
export function readQueryParam(query: string, key: string): string | null {
  const withoutHash = (query.startsWith("?") ? query.slice(1) : query).split("#", 1)[0] ?? "";
  if (!withoutHash || !key) return null;
  let found = false;
  let value = "";
  for (const part of withoutHash.split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const rawKey = eq === -1 ? part : part.slice(0, eq);
    const rawValue = eq === -1 ? "" : part.slice(eq + 1);
    const decodedKey = decodeQueryComponent(rawKey);
    if (decodedKey !== key) continue;
    const decodedValue = decodeQueryComponent(rawValue);
    if (decodedValue === null) continue;
    found = true;
    value = decodedValue;
    break;
  }
  return found ? value : null;
}
