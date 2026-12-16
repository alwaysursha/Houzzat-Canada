/**
 * Client-facing address, lot, and search wording.
 * Search expansion and missing facts stay visible.
 */

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Kilometres shown on a card and in its match sentence. */
export function shownDistanceKm(distanceKm: number): number {
  return Math.round(distanceKm * 10) / 10;
}

export function distanceAwayLabel(distanceKm: number): string {
  return `${shownDistanceKm(distanceKm).toFixed(1)} km away`;
}

export function displayAddress(input: {
  addressLine: string;
  unitNumber?: string | null;
  city?: string | null;
}): string {
  const city = input.city?.trim() ?? "";
  let line = input.addressLine.trim().replace(/\s+/g, " ");
  if (city) {
    const trailing = new RegExp(`(?:,\\s*|\\s+)${escapeRegExp(city)}$`, "i");
    line = line.replace(trailing, "").replace(/,\s*$/, "").trim();
  }
  const unit = input.unitNumber?.trim() ?? "";
  if (unit && !line.toLowerCase().includes(unit.toLowerCase())) {
    line = line ? `${line}, ${unit}` : unit;
  }
  if (!city) return line;
  if (line.toLowerCase().endsWith(city.toLowerCase())) return line;
  return line ? `${line}, ${city}` : city;
}

const LOT_UNITS: Record<string, string> = {
  acre: "acres",
  acres: "acres",
  ac: "acres",
  "square feet": "sq ft",
  "square foot": "sq ft",
  sqft: "sq ft",
  "sq ft": "sq ft",
  "sq. ft": "sq ft",
  "sq. ft.": "sq ft",
  sf: "sq ft",
  feet: "ft",
  ft: "ft",
  hectare: "hectares",
  hectares: "hectares",
  ha: "hectares",
  "square meters": "sq m",
  "square metres": "sq m",
  sqm: "sq m",
};

function namedLotUnit(value: string | null | undefined): string | null {
  const key = value?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";
  if (!key) return null;
  return LOT_UNITS[key] ?? null;
}

function areaAlreadyNamesUnit(area: string): boolean {
  return /\b(acres?|sq\.?\s*ft|sqft|square\s+feet|hectares?|sq\.?\s*m|square\s+met(?:er|re)s)\b/i.test(
    area,
  );
}

/**
 * A lot figure is shown only with a verified unit.
 * A bare number is treated as not recorded so acres and square feet are not mixed.
 */
export function formatLotMeasurement(
  area: string | null | undefined,
  units: string | null | undefined,
): string | null {
  const raw = area?.trim() ?? "";
  if (!raw) return null;
  if (areaAlreadyNamesUnit(raw)) return raw;
  const unit = namedLotUnit(units);
  if (!unit) return null;
  return `${raw} ${unit}`;
}

export function lotMeasurementLabel(
  area: string | null | undefined,
  units: string | null | undefined,
): string {
  return formatLotMeasurement(area, units) ?? "Not recorded";
}

/**
 * Plain-language search note. Distances, dates, counts, and whether the
 * search was widened stay in the sentence.
 */
export function clientSearchExplanation(note: string): string {
  return note
    .replaceAll(
      "The property category was not changed between stages.",
      "The property type stayed the same.",
    )
    .replace(/Subject category remained ([^.]+)\./g, "Property type stayed $1.")
    .replaceAll(
      "The permitted expansion stages ran through",
      "The search was widened through",
    )
    .replaceAll(
      "Expansion stopped because the requested count was reached.",
      "The search stopped once enough sold homes were found.",
    )
    .replaceAll(
      "Expansion stopped because no further stage is permitted.",
      "The search stopped at the widest area this report allows.",
    )
    .replaceAll("Search criteria were not widened.", "The search was not widened.")
    .replaceAll("Search criteria were widened.", "The search was widened.")
    .replaceAll("No filters were relaxed.", "The search was not widened.")
    .replaceAll(
      "Expansion is off, so the search stopped.",
      "Widening was turned off, so the search stopped there.",
    )
    .replaceAll(
      "The tighter search found fewer sold comparables than requested",
      "The first search found fewer sold homes than requested",
    )
    .replaceAll("sold comparables", "sold homes")
    .replace(/\s+/g, " ")
    .trim();
}
