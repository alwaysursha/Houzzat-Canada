/**
 * Display format for Canada/US numbers: (123) 456 - 7890.
 * Keep aligned with src/lib/phone/format.ts. Dialing still uses E.164.
 */

const NANP_DISPLAY = /^\((\d{3})\)\s(\d{3})\s-\s(\d{4})$/;

export function formatPhoneDisplay(raw: string | null | undefined): string {
  if (raw == null) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (NANP_DISPLAY.test(trimmed)) return trimmed;

  let digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (/^[2-9]\d{9}$/.test(digits)) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)} - ${digits.slice(6)}`;
  }

  const allDigits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+") && allDigits.length >= 8 && allDigits.length <= 15) {
    return `+${allDigits}`;
  }
  return trimmed;
}

export function formatPhoneAsYouType(raw: string | null | undefined): string {
  if (raw == null) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const hadPlus = trimmed.startsWith("+");
  let digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (hadPlus && digits.length > 0 && !digits.startsWith("1")) {
    return `+${digits.slice(0, 15)}`;
  }
  if (digits.startsWith("1") && digits.length > 10) digits = digits.slice(1);
  digits = digits.slice(0, 10);

  const area = digits.slice(0, 3);
  const mid = digits.slice(3, 6);
  const last = digits.slice(6, 10);
  if (digits.length === 0) return "";
  if (digits.length <= 3) return `(${area}`;
  if (digits.length <= 6) return `(${area}) ${mid}`;
  return `(${area}) ${mid} - ${last}`;
}

export function phoneDigitsMatch(left: string, right: string): boolean {
  const normalize = (value: string) => {
    let digits = value.replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
    return digits;
  };
  return normalize(left) === normalize(right);
}
