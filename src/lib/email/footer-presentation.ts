import { HIGH_OCTANE_LOGO_URL } from "@/lib/tenancy/templates/resolve-royal-collection-view";
import { formatOfficePhoneDisplay } from "@/lib/email/phone-display";

const ICON_ASSET =
  /houzzat-house-mark|houzzat-app-icon|houzzat-favicon|houzzat-pro-icon|houzzat-pro-mark|houzzat-android-splash|(?:^|\/)mark\.(?:png|svg|webp|jpe?g)(?:$|\?)/i;

const WORDMARK_ASSET =
  /wordmark|text-logo|logo-word|high-octane\/logo(?:-ink)?\.svg|(?:^|\/)logo\.svg(?:$|\?)/i;

const STREET_SUFFIX =
  /\b(?:street|st|avenue|ave|road|rd|boulevard|blvd|drive|dr|crescent|cres|court|ct|place|pl|lane|ln|way|trail|terrace|terr|circle|cir|parkway|pkwy|highway|hwy|line)\b\.?$/i;

const LOCALITY_LINE =
  /^.+,\s*[A-Za-z]{2}(?:[,\s]+[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d)?\.?$/;

const OFFICE_LABEL =
  /^(?:office(?:\s+(?:no\.?|number|phone|tel|telephone))?|main(?:\s+office)?|brokerage(?:\s+phone)?)\s*[:.\-–—]\s*(.+)$/i;

const PHONE_RUN = /\d[\d\s().+-]{6,}\d/g;

export type EmailFooterWordmark =
  | { kind: "image"; src: string; alt: string }
  | { kind: "text"; label: string };

export type RenderedOfficeContact = {
  phone: string | null;
  street: string | null;
  locality: string | null;
  /**
   * Legal lines that were not the office phone or address.
   * Null when the caller had no footer text.
   */
  remainder: string | null;
};

function absoluteAsset(url: string, origin: string): string {
  const raw = url.trim();
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("//")) return `https:${raw}`;
  const base = origin.replace(/\/$/, "");
  return `${base}${raw.startsWith("/") ? "" : "/"}${raw}`;
}

function lastTenDigits(value: string | null | undefined): string | null {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  return digits.slice(-10);
}

function samePhone(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  const a = lastTenDigits(left);
  const b = lastTenDigits(right);
  return Boolean(a && b && a === b);
}

/**
 * Contact ink for the footer theme.
 * A light or link-blue tenant primary is not used, because Gmail renders it
 * as a default hyperlink. HIGH OCTANE stays ivory on navy.
 */
export function footerContactColor(
  primaryColor: string | null | undefined,
  surface: "light" | "dark",
): string {
  if (surface === "dark") return "#F4EFE6";
  const match = primaryColor?.trim().match(/^#([0-9a-fA-F]{6})$/);
  if (!match?.[1]) return "#14201C";
  const hex = match[1];
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const linkBlue = b > r + 25 && b >= g && b > 90 && luminance > 0.18 && luminance < 0.72;
  if (linkBlue || luminance > 0.55) return "#14201C";
  return `#${hex.toUpperCase()}`;
}

/**
 * Website wordmark for the footer.
 * HIGH OCTANE uses its existing lockup file, symbol included — it is not cropped.
 * Icon and house-mark files are not wordmarks; those tenants get the site's
 * text treatment (display name) instead of a new logo.
 */
export function resolveEmailFooterWordmark(input: {
  displayName: string;
  logoUrl?: string | null;
  websiteUrl: string;
  presentation?: "high-octane" | null;
}): EmailFooterWordmark {
  const label = input.displayName.trim() || "Houzzat";
  if (input.presentation === "high-octane") {
    return {
      kind: "image",
      src: absoluteAsset(HIGH_OCTANE_LOGO_URL, input.websiteUrl),
      alt: label,
    };
  }
  const logo = input.logoUrl?.trim() ?? "";
  if (logo && WORDMARK_ASSET.test(logo) && !ICON_ASSET.test(logo)) {
    return {
      kind: "image",
      src: absoluteAsset(logo, input.websiteUrl),
      alt: label,
    };
  }
  return { kind: "text", label };
}

/** Break Gmail address detection without turning the address into a link. */
export function resistAddressAutodetect(value: string): string {
  return value
    .replace(/(\d+)/, "$1\u200B")
    .replace(
      /([A-Za-z]\d[A-Za-z])(\s?)(\d[A-Za-z]\d)/g,
      "$1\u200B$2$3",
    );
}

function footerLines(footerText: string | null): string[] | null {
  if (footerText == null) return null;
  return footerText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function isLocalityLine(line: string): boolean {
  return LOCALITY_LINE.test(line.trim());
}

function isStreetLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length > 90) return false;
  if (OFFICE_LABEL.test(trimmed)) return false;
  return STREET_SUFFIX.test(trimmed);
}

function splitStreetCommaCity(
  line: string,
): { street: string; locality: string } | null {
  const comma = line.indexOf(",");
  if (comma <= 0) return null;
  const street = line.slice(0, comma).trim();
  const locality = line.slice(comma + 1).trim();
  if (!street || !locality) return null;
  if (!STREET_SUFFIX.test(street)) return null;
  if (locality.length > 80) return null;
  return { street, locality };
}

function officePhoneFromLine(line: string): string | null {
  const match = line.trim().match(OFFICE_LABEL);
  const value = match?.[1]?.trim();
  if (!value) return null;
  const runs = value.match(PHONE_RUN) ?? [];
  if (runs.length !== 1) return null;
  return value;
}

function collapse(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function lineMatchesAddress(
  line: string,
  street: string | null,
  locality: string | null,
  saved: string | null,
): boolean {
  const folded = collapse(line);
  if (street && folded === collapse(street)) return true;
  if (locality && folded === collapse(locality)) return true;
  if (saved && folded === collapse(saved.replace(/\n/g, ", "))) return true;
  if (street && locality && folded === collapse(`${street}, ${locality}`)) {
    return true;
  }
  return false;
}

function splitSavedAddress(raw: string): {
  street: string | null;
  locality: string | null;
} {
  const lines = raw
    .split(/\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length >= 2) {
    const localityAt = lines.findIndex((line) => isLocalityLine(line));
    if (localityAt > 0) {
      return {
        street: lines.slice(0, localityAt).join(", "),
        locality: lines.slice(localityAt).join(", "),
      };
    }
    return { street: lines[0] ?? null, locality: lines.slice(1).join(", ") };
  }
  const only = lines[0] ?? "";
  const paired = splitStreetCommaCity(only);
  if (paired) return paired;
  if (isLocalityLine(only)) return { street: null, locality: only };
  return { street: only || null, locality: null };
}

function parseAddressLines(lines: string[]): {
  street: string | null;
  locality: string | null;
  consumed: Set<number>;
} {
  const consumed = new Set<number>();
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const paired = splitStreetCommaCity(line);
    if (paired) {
      consumed.add(index);
      return { ...paired, consumed };
    }
  }
  const streetAt = lines.findIndex((line) => isStreetLine(line));
  if (streetAt < 0) return { street: null, locality: null, consumed };
  consumed.add(streetAt);
  const next = lines[streetAt + 1];
  if (next && isLocalityLine(next)) {
    consumed.add(streetAt + 1);
    return { street: lines[streetAt] ?? null, locality: next, consumed };
  }
  return { street: lines[streetAt] ?? null, locality: null, consumed };
}

/**
 * Render-only. Prefers saved brokerage phone and address, then known footer
 * lines such as `Office:` plus a following street and city line.
 * The agent's cell is never reused as the office number.
 * Lines that are not a phone or an address stay in `remainder`.
 */
export function extractRenderedOfficeContact(input: {
  footerText: string | null;
  brokeragePhone?: string | null;
  brokerageAddress?: string | null;
  agentPhone?: string | null;
}): RenderedOfficeContact {
  const lines = footerLines(input.footerText);
  const working = lines ? [...lines] : [];
  const savedPhone = input.brokeragePhone?.trim() || null;
  const savedAddress = input.brokerageAddress?.trim() || null;
  let phoneSource: string | null = null;
  if (savedPhone && !samePhone(savedPhone, input.agentPhone)) {
    phoneSource = savedPhone;
  } else {
    const officeLine = working.find((line) => officePhoneFromLine(line));
    const parsed = officeLine ? officePhoneFromLine(officeLine) : null;
    if (parsed && !samePhone(parsed, input.agentPhone)) phoneSource = parsed;
  }

  let street: string | null = null;
  let locality: string | null = null;
  if (savedAddress) {
    const split = splitSavedAddress(savedAddress);
    street = split.street;
    locality = split.locality;
  } else if (lines) {
    const parsed = parseAddressLines(working);
    street = parsed.street;
    locality = parsed.locality;
  }

  const remainderLines =
    lines?.filter((line) => {
      if (phoneSource && officePhoneFromLine(line) && samePhone(line, phoneSource)) {
        return false;
      }
      if (
        (street || locality) &&
        lineMatchesAddress(line, street, locality, savedAddress)
      ) {
        return false;
      }
      return true;
    }) ?? null;

  return {
    phone: formatOfficePhoneDisplay(phoneSource),
    street,
    locality,
    remainder: remainderLines ? remainderLines.join("\n") : null,
  };
}

export function formatOfficeContactPlainText(office: {
  phone?: string | null;
  street?: string | null;
  locality?: string | null;
}): string | null {
  const lines: string[] = [];
  const phone = office.phone?.trim() || null;
  const street = office.street?.trim() || null;
  const locality = office.locality?.trim() || null;
  if (phone) lines.push(`Office No: ${phone}`);
  if (street && locality) {
    lines.push(`Address: ${street}`);
    lines.push(`         ${locality}`);
  } else if (street) {
    lines.push(`Address: ${street}`);
  } else if (locality) {
    lines.push(`Address: ${locality}`);
  }
  return lines.length > 0 ? lines.join("\n") : null;
}

export function brandedFooterPlainText(input: {
  footerNote?: string | null;
  footerOfficePhone?: string | null;
  footerOfficeStreet?: string | null;
  footerOfficeLocality?: string | null;
} | null | undefined): string | null {
  if (!input) return null;
  const office = formatOfficeContactPlainText({
    phone: input.footerOfficePhone,
    street: input.footerOfficeStreet,
    locality: input.footerOfficeLocality,
  });
  const legal = input.footerNote
    ?.replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join("\n");
  const parts = [office, legal].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join("\n") : null;
}
