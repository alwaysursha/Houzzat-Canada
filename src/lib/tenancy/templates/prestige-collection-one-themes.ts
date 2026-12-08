/**
 * Prestige Collection — Signature One.
 * Operator-assigned. Not offered in the owner Website Design catalog.
 * Licensed atmosphere photography ships with the template. A website marketing
 * portrait is a per-workspace design asset and stays independent of the agent
 * profile photograph.
 */
import {
  PRESTIGE_COLLECTION_ONE_TEMPLATE_ID,
  buildThemeId,
  type TemplateThemeDefinition,
} from "./types";

export const PRESTIGE_COLLECTION_ONE_THEMES: readonly TemplateThemeDefinition[] = [
  {
    key: "signature",
    id: buildThemeId(PRESTIGE_COLLECTION_ONE_TEMPLATE_ID, "signature"),
    label: "Signature",
    description: "Ink, bone, and champagne for a premium team or agent website.",
    palette: {
      primary: "#060607",
      secondary: "#111114",
      accent: "#C9A86A",
      surfaceTint: "#F2EEE6",
    },
  },
];
