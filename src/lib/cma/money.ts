/**
 * Whole-dollar CAD amounts for CMA inputs.
 * Accepts 725000, $725,000, and 725,000.00.
 * Rejects grouped digits that are not thousands, and values that are not finite.
 */

export type CadAmount =
  | { ok: true; amount: number | null }
  | { ok: false; message: string };

const INVALID = "Enter a price like 725000 or 725,000.";

export function parseCadAmount(raw: string): CadAmount {
  const trimmed = raw
    .trim()
    .replace(/^\$/, "")
    .replace(/cad$/i, "")
    .replace(/\s+/g, "");
  if (trimmed === "") return { ok: true, amount: null };
  if (!/^[\d,]+(\.\d+)?$/.test(trimmed)) return { ok: false, message: INVALID };

  const [whole, fraction] = trimmed.split(".");
  if (whole == null || whole === "") return { ok: false, message: INVALID };
  if (fraction != null && (fraction.length === 0 || fraction.length > 2)) {
    return { ok: false, message: "Use at most two decimal places, or omit cents." };
  }
  if (fraction != null && Number(fraction) !== 0) {
    return { ok: false, message: "Enter a whole-dollar price." };
  }
  if (whole.includes(",")) {
    const groups = whole.split(",");
    const [head, ...rest] = groups;
    if (
      !head ||
      head.length === 0 ||
      head.length > 3 ||
      rest.some((group) => group.length !== 3)
    ) {
      return {
        ok: false,
        message: "Use commas in groups of three, such as 725,000.",
      };
    }
  }

  const digits = whole.replace(/,/g, "");
  if (!/^\d+$/.test(digits)) return { ok: false, message: INVALID };
  const amount = Number(digits);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return { ok: false, message: "Enter a price greater than zero." };
  }
  return { ok: true, amount };
}

export function formatCad(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `$${Math.round(value).toLocaleString("en-CA")}`;
}
