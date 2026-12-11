const EXTENSION_SUFFIX =
  /\s+((?:ext\.?|extension|x)\s*\d+)\s*$/i;

/**
 * Display formatting only. Stored phone columns are never rewritten.
 * North American ten-digit numbers, including a leading 1 or +1, are formatted.
 * Any other length or country code is returned unchanged.
 */
function splitExtension(raw: string): { main: string; extension: string | null } {
  const match = raw.trim().match(EXTENSION_SUFFIX);
  if (!match || match.index == null) {
    return { main: raw.trim(), extension: null };
  }
  return {
    main: raw.trim().slice(0, match.index).trim(),
    extension: match[1]?.replace(/\s+/g, " ").trim() ?? null,
  };
}

/** Ten-digit NANP key, or null when the number must not be reformatted. */
function nanpDigits(main: string): string | null {
  const compact = main.replace(/[^\d+]/g, "");
  if (compact.includes("+") && !compact.startsWith("+")) return null;
  const digits = compact.replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (
    digits.length === 11 &&
    digits.startsWith("1") &&
    (compact.startsWith("+1") || compact.startsWith("1"))
  ) {
    return digits.slice(1);
  }
  return null;
}

function withExtension(formatted: string, extension: string | null): string {
  return extension ? `${formatted} ${extension}` : formatted;
}

/** Agent cell: `(647) 221 - 4949`. */
export function formatAgentCellDisplay(
  phone: string | null | undefined,
): string | null {
  const raw = phone?.trim();
  if (!raw) return null;
  const { main, extension } = splitExtension(raw);
  const digits = nanpDigits(main);
  if (!digits) return raw;
  const formatted = `(${digits.slice(0, 3)}) ${digits.slice(3, 6)} - ${digits.slice(6)}`;
  return withExtension(formatted, extension);
}

/** Office line: `(905) 793 - 5000`. */
export function formatOfficePhoneDisplay(
  phone: string | null | undefined,
): string | null {
  const raw = phone?.trim();
  if (!raw) return null;
  const { main, extension } = splitExtension(raw);
  const digits = nanpDigits(main);
  if (!digits) return raw;
  const formatted = `(${digits.slice(0, 3)}) ${digits.slice(3, 6)} - ${digits.slice(6)}`;
  return withExtension(formatted, extension);
}

/** Build a safe tel: href; returns null when the phone is not dialable. */
export function buildTelHref(phone: string | null | undefined): string | null {
  const raw = phone?.trim();
  if (!raw) return null;
  const normalized = raw.replace(/[^\d+]/g, "");
  const digits = normalized.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  if (normalized.includes("+") && !normalized.startsWith("+")) return null;
  return `tel:${normalized.startsWith("+") ? `+${digits}` : digits}`;
}
