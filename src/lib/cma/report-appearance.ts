/**
 * Agent CMA colour. Stored on the existing user preference JSON and copied
 * onto each report snapshot. It does not change website or CRM branding.
 */

export const CMA_REPORT_APPEARANCE_KEY = "cmaReportAppearance" as const;

/** Standard blue used when a workspace has no saved brand colour. */
export const NEUTRAL_WORKSPACE_BLUE = "#2563eb";

export const CMA_REPORT_COLORS = [
  { id: "forest", label: "Forest Green", hex: "#1B4332" },
  { id: "sage", label: "Sage Green", hex: "#4A7C59" },
  { id: "royal", label: "Royal Blue", hex: "#1D4E89" },
  { id: "navy", label: "Midnight Navy", hex: "#0B1F3A" },
  { id: "charcoal", label: "Charcoal", hex: "#1C1917" },
  { id: "burgundy", label: "Burgundy", hex: "#6B2D3C" },
  { id: "gold", label: "Antique Gold", hex: "#8A6A2F" },
  { id: "black", label: "Black", hex: "#111111" },
] as const;

export type CmaReportColorId = (typeof CMA_REPORT_COLORS)[number]["id"];

export function normalizeReportHex(value: string | null | undefined): string | null {
  const match = value?.trim().match(/^#?([0-9a-fA-F]{6})$/);
  if (!match) return null;
  return `#${match[1]!.toLowerCase()}`;
}

export function readAgentReportColor(prefs: unknown): string | null {
  if (!prefs || typeof prefs !== "object" || Array.isArray(prefs)) return null;
  const stored = (prefs as Record<string, unknown>)[CMA_REPORT_APPEARANCE_KEY];
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return null;
  return normalizeReportHex((stored as { color?: unknown }).color as string | null | undefined);
}

export function writeAgentReportColor(existing: unknown, color: string): Record<string, unknown> {
  const hex = normalizeReportHex(color);
  if (!hex) throw new Error("Report colour must be a 6-digit hex value.");
  const base =
    existing && typeof existing === "object" && !Array.isArray(existing)
      ? { ...(existing as Record<string, unknown>) }
      : {};
  base[CMA_REPORT_APPEARANCE_KEY] = { color: hex };
  return base;
}

/** Keep the CMA colour when notification preferences are rewritten. */
export function retainAgentReportColor(
  existing: unknown,
  next: Record<string, unknown>,
): Record<string, unknown> {
  const color = readAgentReportColor(existing);
  if (!color) return next;
  if (CMA_REPORT_APPEARANCE_KEY in next) return next;
  return { ...next, [CMA_REPORT_APPEARANCE_KEY]: { color } };
}

export function resolveReportColor(input: {
  snapshotColor: string | null | undefined;
  agentDefault: string | null | undefined;
  workspaceColor: string | null | undefined;
  /** Delivered reports do not follow a later change to the agent default. */
  delivered: boolean;
}): string {
  const snapshot = normalizeReportHex(input.snapshotColor);
  if (snapshot) return snapshot;
  if (!input.delivered) {
    const agent = normalizeReportHex(input.agentDefault);
    if (agent) return agent;
  }
  return normalizeReportHex(input.workspaceColor) ?? "#1c1917";
}

export function workspaceColorIsNeutralFallback(input: {
  explicitPrimary: string | null | undefined;
  themeApplied: boolean;
}): boolean {
  if (input.themeApplied) return false;
  return normalizeReportHex(input.explicitPrimary) == null;
}
