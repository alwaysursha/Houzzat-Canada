/**
 * Signature Portal — Semi-Branded.
 * Midnight navy is the template palette. Workspace branding still supplies
 * the business name, logo, agent, and contact details.
 */
import {
  SIGNATURE_PORTAL_TEMPLATE_ID,
  buildThemeId,
  type TemplateThemeDefinition,
} from "./types";

/** Decorative highlight for Signature Portal figures. Workspace colors still supply navy and ivory. */
export const SIGNATURE_PORTAL_HIGHLIGHT = "#D3B46D";

export const SIGNATURE_PORTAL_THEMES: readonly TemplateThemeDefinition[] = [
  {
    key: "semi-branded",
    id: buildThemeId(SIGNATURE_PORTAL_TEMPLATE_ID, "semi-branded"),
    label: "Semi-Branded",
    description:
      "Midnight navy and warm white. Property search leads; agent identity stays subtle.",
    palette: {
      primary: "#142B42",
      secondary: "#203D58",
      accent: "#142B42",
      surfaceTint: "#F7F5F2",
    },
  },
];
