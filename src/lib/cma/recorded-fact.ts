/** A recorded zero stays visible. A missing value is not called zero. */

export function recordedCount(
  value: number | null | undefined,
  suffix: string,
): string {
  if (value == null || !Number.isFinite(value)) return "Not recorded";
  return `${value} ${suffix}`;
}

export function recordedArea(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Size not recorded";
  return `${value.toLocaleString("en-CA")} sf`;
}
