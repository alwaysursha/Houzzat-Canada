export type TechnicalMfaSecretState = {
  secret: string;
  lastCounter: number | null;
};

export function parseMfaSecretPayload(
  plain: string | null | undefined,
): TechnicalMfaSecretState | null {
  const trimmed = plain?.trim() ?? "";
  if (!trimmed) return null;
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        secret?: unknown;
        lastCounter?: unknown;
      };
      if (typeof parsed.secret !== "string" || !parsed.secret.trim()) {
        return null;
      }
      return {
        secret: parsed.secret.trim(),
        lastCounter:
          typeof parsed.lastCounter === "number" &&
          Number.isFinite(parsed.lastCounter)
            ? parsed.lastCounter
            : null,
      };
    } catch {
      return null;
    }
  }
  return { secret: trimmed, lastCounter: null };
}

export function serializeMfaSecretPayload(
  state: TechnicalMfaSecretState,
): string {
  return JSON.stringify({
    v: 1,
    secret: state.secret,
    lastCounter: state.lastCounter,
  });
}

export function totpCounterIsReplay(
  matchedCounter: number,
  lastCounter: number | null,
): boolean {
  return lastCounter != null && matchedCounter <= lastCounter;
}
