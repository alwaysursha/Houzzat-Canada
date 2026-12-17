/**
 * Stage 6.11A/B/E.1 — static template catalog + themeId resolution.
 */
import { AGENT_SIGNATURE_THEMES } from "./agent-signature-themes";
import { DEFAULT_SIGNATURE_THEMES } from "./default-signature-themes";
import { PRESTIGE_COLLECTION_ONE_THEMES } from "./prestige-collection-one-themes";
import { ROYAL_COLLECTION_ONE_THEMES } from "./royal-collection-one-themes";
import { SIGNATURE_PORTAL_THEMES } from "./signature-portal-themes";
import { TEAM_SIGNATURE_THEMES } from "./team-signature-themes";
import {
  AGENT_SIGNATURE_TEMPLATE_ID,
  DEFAULT_TEMPLATE_ID,
  IMPLEMENTED_TEMPLATE_IDS,
  PRESTIGE_COLLECTION_ONE_TEMPLATE_ID,
  RESERVED_TEMPLATE_IDS,
  SIGNATURE_PORTAL_TEMPLATE_ID,
  ROYAL_COLLECTION_ONE_TEMPLATE_ID,
  TEAM_SIGNATURE_TEMPLATE_ID,
  TEMPLATE_CATEGORIES,
  buildThemeId,
  parseThemeId,
  type ImplementedTemplateId,
  type TemplateCategory,
  type TemplateDefinition,
  type TemplateThemeDefinition,
  type TemplateThemePalette,
} from "./types";

export {
  AGENT_SIGNATURE_TEMPLATE_ID,
  DEFAULT_TEMPLATE_ID,
  TEAM_SIGNATURE_TEMPLATE_ID,
  ROYAL_COLLECTION_ONE_TEMPLATE_ID,
  PRESTIGE_COLLECTION_ONE_TEMPLATE_ID,
  SIGNATURE_PORTAL_TEMPLATE_ID,
  IMPLEMENTED_TEMPLATE_IDS,
  RESERVED_TEMPLATE_IDS,
  TEMPLATE_CATEGORIES,
  DEFAULT_THEME_KEYS,
  AGENT_SIGNATURE_THEME_KEYS,
  TEAM_SIGNATURE_THEME_KEYS,
  ROYAL_COLLECTION_ONE_THEME_KEYS,
  buildThemeId,
  parseThemeId,
} from "./types";
export type {
  AgentSignatureThemeKey,
  DefaultThemeKey,
  TeamSignatureThemeKey,
  RoyalCollectionOneThemeKey,
  ImplementedTemplateId,
  TemplateCategory,
  TemplateDefinition,
  TemplateThemeDefinition,
  TemplateThemePalette,
} from "./types";

const DEFAULT_TEMPLATE: TemplateDefinition = {
  id: DEFAULT_TEMPLATE_ID,
  category: "DEFAULT",
  categoryLabel: "Default",
  label: "Default",
  description:
    "The current HouzzatPRO tenant website — same layout and features, six visual themes.",
  selectable: true,
  presentationReady: true,
  themes: DEFAULT_SIGNATURE_THEMES,
};

const AGENT_SIGNATURE_TEMPLATE: TemplateDefinition = {
  id: AGENT_SIGNATURE_TEMPLATE_ID,
  category: "AGENT",
  categoryLabel: "Agent Branded",
  label: "Agent Signature",
  description:
    "High-end personal agent brand website — editorial photography, agent-first hero, and premium presentation.",
  selectable: true,
  presentationReady: true,
  themes: AGENT_SIGNATURE_THEMES,
};

/**
 * Luxury template. Hidden from the owner catalog until approved.
 * A workspace renders it only when its saved theme is the signature theme.
 */
const ROYAL_COLLECTION_ONE_TEMPLATE: TemplateDefinition = {
  id: ROYAL_COLLECTION_ONE_TEMPLATE_ID,
  category: "AGENT",
  categoryLabel: "Agent Branded",
  label: "Royal Collection — Signature One",
  description:
    "Personal luxury homepage. Available after a workspace is explicitly assigned this theme.",
  selectable: false,
  presentationReady: false,
  themes: ROYAL_COLLECTION_ONE_THEMES,
};

/**
 * Premium template. Hidden from the owner catalog until approved.
 * A workspace renders it only when its saved theme is the signature theme.
 */
const PRESTIGE_COLLECTION_ONE_TEMPLATE: TemplateDefinition = {
  id: PRESTIGE_COLLECTION_ONE_TEMPLATE_ID,
  category: "TEAM",
  categoryLabel: "Prestige Collection",
  label: "Prestige Collection — Signature One",
  description:
    "Premium team and agent website. Available after a workspace is explicitly assigned this theme.",
  selectable: false,
  presentationReady: false,
  themes: PRESTIGE_COLLECTION_ONE_THEMES,
};

/**
 * Stage 6.11E.2 / V1 launch — Team Signature is commercially selectable.
 */
const TEAM_SIGNATURE_TEMPLATE: TemplateDefinition = {
  id: TEAM_SIGNATURE_TEMPLATE_ID,
  category: "TEAM",
  categoryLabel: "Team Branded",
  label: "Team Signature",
  description:
    "Premium team-brand-first website — collective brand, local market presence, and team services.",
  selectable: true,
  presentationReady: true,
  themes: TEAM_SIGNATURE_THEMES,
};

const SIGNATURE_PORTAL_TEMPLATE: TemplateDefinition = {
  id: SIGNATURE_PORTAL_TEMPLATE_ID,
  category: "AGENT",
  categoryLabel: "Agent Branded",
  label: "Signature Portal — Semi-Branded",
  description:
    "Property-first discovery website with understated agent branding. Client name, logo, brokerage, and service areas come from the workspace.",
  selectable: true,
  presentationReady: true,
  themes: SIGNATURE_PORTAL_THEMES,
};

const TEMPLATES_BY_ID: Record<ImplementedTemplateId, TemplateDefinition> = {
  [DEFAULT_TEMPLATE_ID]: DEFAULT_TEMPLATE,
  [AGENT_SIGNATURE_TEMPLATE_ID]: AGENT_SIGNATURE_TEMPLATE,
  [TEAM_SIGNATURE_TEMPLATE_ID]: TEAM_SIGNATURE_TEMPLATE,
  [ROYAL_COLLECTION_ONE_TEMPLATE_ID]: ROYAL_COLLECTION_ONE_TEMPLATE,
  [PRESTIGE_COLLECTION_ONE_TEMPLATE_ID]: PRESTIGE_COLLECTION_ONE_TEMPLATE,
  [SIGNATURE_PORTAL_TEMPLATE_ID]: SIGNATURE_PORTAL_TEMPLATE,
};

const THEMES_BY_ID = new Map<string, TemplateThemeDefinition>([
  ...DEFAULT_SIGNATURE_THEMES.map((theme) => [theme.id, theme] as const),
  ...AGENT_SIGNATURE_THEMES.map((theme) => [theme.id, theme] as const),
  ...TEAM_SIGNATURE_THEMES.map((theme) => [theme.id, theme] as const),
  ...ROYAL_COLLECTION_ONE_THEMES.map((theme) => [theme.id, theme] as const),
  ...PRESTIGE_COLLECTION_ONE_THEMES.map((theme) => [theme.id, theme] as const),
  ...SIGNATURE_PORTAL_THEMES.map((theme) => [theme.id, theme] as const),
]);

/** OWNER-selectable templates for onboarding Website Design. */
export function listSelectableTemplates(): readonly TemplateDefinition[] {
  return IMPLEMENTED_TEMPLATE_IDS.map((id) => TEMPLATES_BY_ID[id]).filter(
    (template) => template.selectable,
  );
}

/** All catalog-implemented templates (including non-selectable foundations). */
export function listImplementedTemplates(): readonly TemplateDefinition[] {
  return IMPLEMENTED_TEMPLATE_IDS.map((id) => TEMPLATES_BY_ID[id]);
}

export function getTemplate(
  templateId: string,
): TemplateDefinition | null {
  if (
    (IMPLEMENTED_TEMPLATE_IDS as readonly string[]).includes(templateId)
  ) {
    return TEMPLATES_BY_ID[templateId as ImplementedTemplateId];
  }
  return null;
}

export function getThemeById(
  themeId: string | null | undefined,
): TemplateThemeDefinition | null {
  if (!themeId) return null;
  return THEMES_BY_ID.get(themeId.trim()) ?? null;
}

export function isValidThemeId(themeId: string | null | undefined): boolean {
  return getThemeById(themeId) != null;
}

/**
 * Resolve palette from persisted themeId.
 * Invalid / unknown / null → null (caller keeps existing brand colors).
 */
export function resolveThemePalette(
  themeId: string | null | undefined,
): TemplateThemePalette | null {
  return getThemeById(themeId)?.palette ?? null;
}

/**
 * Template id from persisted themeId for generic catalog resolution.
 * null/unknown → Default.
 * Templates with presentationReady=false → Default.
 * An assigned Royal Collection theme uses resolvePersistedPublicTemplateId.
 */
export function resolveTemplateIdFromThemeId(
  themeId: string | null | undefined,
): ImplementedTemplateId {
  const parsed = parseThemeId(themeId);
  if (!parsed) return DEFAULT_TEMPLATE_ID;
  const template = getTemplate(parsed.templateId);
  if (!template || !template.presentationReady) return DEFAULT_TEMPLATE_ID;
  return template.id;
}

/**
 * Public layout for a theme already stored on the workspace.
 * Royal Collection stays out of the owner catalog, and renders only when
 * `royal-collection-one:signature` was explicitly assigned.
 */
export function resolvePersistedPublicTemplateId(
  themeId: string | null | undefined,
): ImplementedTemplateId {
  const parsed = parseThemeId(themeId);
  if (!parsed) return DEFAULT_TEMPLATE_ID;
  const template = getTemplate(parsed.templateId);
  if (!template) return DEFAULT_TEMPLATE_ID;
  if (template.presentationReady) return template.id;
  if (
    template.id !== ROYAL_COLLECTION_ONE_TEMPLATE_ID &&
    template.id !== PRESTIGE_COLLECTION_ONE_TEMPLATE_ID
  ) {
    return DEFAULT_TEMPLATE_ID;
  }
  const exactId = `${parsed.templateId}:${parsed.themeKey}`;
  if (!template.themes.some((theme) => theme.id === exactId)) return DEFAULT_TEMPLATE_ID;
  return template.id;
}

/** Category for a template id (implemented or reserved). */
export function categoryForTemplateId(
  templateId: string,
): TemplateCategory | null {
  const implemented = getTemplate(templateId);
  if (implemented) return implemented.category;
  if (templateId.startsWith("agent")) return "AGENT";
  if (templateId.startsWith("team")) return "TEAM";
  if (templateId.startsWith("brokerage")) return "BROKERAGE";
  if (templateId === "default-signature" || templateId.startsWith("default")) {
    return "DEFAULT";
  }
  return null;
}

export type OnboardingThemeOption = {
  id: string;
  label: string;
  description: string;
  swatch: {
    primary: string;
    secondary: string;
    accent: string;
    surfaceTint: string;
  };
};

export type OnboardingTemplateOption = {
  id: ImplementedTemplateId;
  label: string;
  description: string;
  category: TemplateCategory;
  categoryLabel: string;
  themes: OnboardingThemeOption[];
};

/** Public onboarding catalog — selectable templates only. */
export function listOnboardingTemplateOptions(): OnboardingTemplateOption[] {
  return listSelectableTemplates().map(toOnboardingTemplateOption);
}

/**
 * OWNER Website Design options — selectable catalog, plan-aware.
 * SOLO (no TEAM_MANAGEMENT) does not offer Team Signature.
 */
export function listOwnerWebsiteDesignTemplateOptions(input?: {
  teamRosterEnabled?: boolean;
  includeTemplateId?: string | null;
}): OnboardingTemplateOption[] {
  const teamRosterEnabled = input?.teamRosterEnabled !== false;
  let options = listOnboardingTemplateOptions();
  if (!teamRosterEnabled) {
    options = options.filter((template) => template.category !== "TEAM");
  }
  const includeId = input?.includeTemplateId?.trim() || null;
  if (includeId && !options.some((template) => template.id === includeId)) {
    const extra = getTemplate(includeId);
    if (extra?.presentationReady) {
      options = [...options, toOnboardingTemplateOption(extra)];
    }
  }
  return options;
}

function toOnboardingTemplateOption(
  template: TemplateDefinition,
): OnboardingTemplateOption {
  return {
    id: template.id,
    label: template.label,
    description: template.description,
    category: template.category,
    categoryLabel: template.categoryLabel,
    themes: template.themes.map((theme) => ({
      id: theme.id,
      label: theme.label,
      description: theme.description,
      swatch: { ...theme.palette },
    })),
  };
}

/** @deprecated Prefer listOnboardingTemplateOptions — kept for 6.11A callers. */
export function listDefaultThemeOptionsForOnboarding(): OnboardingThemeOption[] {
  return DEFAULT_SIGNATURE_THEMES.map((theme) => ({
    id: theme.id,
    label: theme.label,
    description: theme.description,
    swatch: { ...theme.palette },
  }));
}

/**
 * True when themeId is a valid, presentation-ready Team Signature theme
 * usable by the public resolver.
 */
export function isValidConfiguredTeamSignatureTheme(
  themeId: string | null | undefined,
): boolean {
  if (!themeId?.trim()) return false;
  const theme = getThemeById(themeId);
  if (!theme) return false;
  const parsed = parseThemeId(theme.id);
  if (!parsed || parsed.templateId !== TEAM_SIGNATURE_TEMPLATE_ID) {
    return false;
  }
  const template = getTemplate(parsed.templateId);
  if (!template?.presentationReady) return false;
  if (!template.themes.some((t) => t.id === theme.id)) return false;
  return resolveTemplateIdFromThemeId(theme.id) === TEAM_SIGNATURE_TEMPLATE_ID;
}

/**
 * Category from persisted theme for Website Setup evaluation.
 * Invalid / null theme → DEFAULT.
 * Plans without TEAM_MANAGEMENT never evaluate as TEAM (no roster/leader gates).
 */
export function resolveOnboardingCategoryFromThemeId(
  themeId: string | null | undefined,
  teamRosterEnabled = true,
): TemplateCategory {
  const templateId = resolveTemplateIdFromThemeId(themeId);
  const template = getTemplate(templateId);
  if (!template?.presentationReady) return "DEFAULT";
  if (!teamRosterEnabled && template.category === "TEAM") return "DEFAULT";
  return template.category;
}

/**
 * Public layout template for a provisioned plan.
 * SOLO never renders Team Signature / roster — Owner Agent identity instead.
 */
export function resolvePublicTemplateIdForPlan(
  templateId: ImplementedTemplateId,
  teamRosterEnabled: boolean,
): ImplementedTemplateId {
  if (!teamRosterEnabled && isTeamSignatureTemplateId(templateId)) {
    return AGENT_SIGNATURE_TEMPLATE_ID;
  }
  return templateId;
}

/**
 * Preview-only themes: presentationReady templates.
 * Must NOT be used for persistence / apply.
 */
export function requireValidPreviewableThemeId(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("INVALID_THEME_ID");
  }
  const theme = getThemeById(raw);
  if (!theme) {
    throw new Error("INVALID_THEME_ID");
  }
  const parsed = parseThemeId(theme.id);
  if (!parsed) {
    throw new Error("INVALID_THEME_ID");
  }
  const template = getTemplate(parsed.templateId);
  if (!template?.presentationReady) {
    throw new Error("INVALID_THEME_ID");
  }
  return theme.id;
}

/** Fail-closed parse for OWNER mutation (selectable templates only). */
export function requireValidSelectableThemeId(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("INVALID_THEME_ID");
  }
  const theme = getThemeById(raw);
  if (!theme) {
    throw new Error("INVALID_THEME_ID");
  }
  const parsed = parseThemeId(theme.id);
  if (!parsed) {
    throw new Error("INVALID_THEME_ID");
  }
  const template = getTemplate(parsed.templateId);
  if (!template?.selectable) {
    throw new Error("INVALID_THEME_ID");
  }
  return theme.id;
}

/**
 * OWNER Website Design persistence gate — selectable catalog themes only.
 * (V1: Team Signature is selectable; no QA-only non-selectable bypass.)
 */
export function requireValidOwnerPersistableThemeId(raw: unknown): string {
  return requireValidSelectableThemeId(raw);
}

/**
 * Unpublished catalog themes a Master Admin may store on WorkspaceBranding.
 * Owners cannot select these. A later public release sets selectable and
 * presentationReady, and this gate stops accepting that theme.
 */
export function requireMasterAdminAssignableThemeId(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("INVALID_THEME_ID");
  }
  const theme = getThemeById(raw);
  if (!theme) {
    throw new Error("INVALID_THEME_ID");
  }
  const parsed = parseThemeId(theme.id);
  if (!parsed) {
    throw new Error("INVALID_THEME_ID");
  }
  const template = getTemplate(parsed.templateId);
  if (!template || template.selectable || template.presentationReady) {
    throw new Error("INVALID_THEME_ID");
  }
  if (!template.themes.some((entry) => entry.id === theme.id)) {
    throw new Error("INVALID_THEME_ID");
  }
  return theme.id;
}

/** True when OWNER Apply may persist this themeId (UI hint). */
export function isOwnerPersistableThemeId(
  themeId: string | null | undefined,
): boolean {
  try {
    requireValidOwnerPersistableThemeId(themeId);
    return true;
  } catch {
    return false;
  }
}

/** @deprecated Prefer requireValidSelectableThemeId */
export function requireValidDefaultThemeId(raw: unknown): string {
  const id = requireValidSelectableThemeId(raw);
  const parsed = parseThemeId(id);
  if (!parsed || parsed.templateId !== DEFAULT_TEMPLATE_ID) {
    throw new Error("INVALID_THEME_ID");
  }
  return id;
}

export function isReservedFutureTemplateId(templateId: string): boolean {
  return (RESERVED_TEMPLATE_IDS as readonly string[]).includes(templateId);
}

export function isAgentSignatureTemplateId(
  templateId: string | null | undefined,
): boolean {
  return templateId === AGENT_SIGNATURE_TEMPLATE_ID;
}

export function isTeamSignatureTemplateId(
  templateId: string | null | undefined,
): boolean {
  return templateId === TEAM_SIGNATURE_TEMPLATE_ID;
}

export function isRoyalCollectionOneTemplateId(
  templateId: string | null | undefined,
): boolean {
  return templateId === ROYAL_COLLECTION_ONE_TEMPLATE_ID;
}

export function isPrestigeCollectionOneTemplateId(
  templateId: string | null | undefined,
): boolean {
  return templateId === PRESTIGE_COLLECTION_ONE_TEMPLATE_ID;
}

export function isSignaturePortalTemplateId(
  templateId: string | null | undefined,
): boolean {
  return templateId === SIGNATURE_PORTAL_TEMPLATE_ID;
}

export { AGENT_SIGNATURE_DEMO } from "./agent-signature-demo";
export { TEAM_SIGNATURE_DEMO } from "./team-signature-demo";
export { TEAM_SIGNATURE_THEMES } from "./team-signature-themes";
export { formatCommunityDisplayName } from "./format-community-display-name";
export {
  resolveAgentSignatureView,
  type AgentSignatureView,
} from "./resolve-agent-signature-view";
export {
  resolveTeamSignatureView,
  type TeamSignatureView,
  type TeamSignatureMemberPlaceholder,
} from "./resolve-team-signature-view";
