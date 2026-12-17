/**
 * Master Admin workspace branding edits.
 * Assets and colours stay on WorkspaceBranding. The caller must already be
 * an authorized platform operator. The workspace id comes from the route.
 */

import type { PrismaClient } from "@prisma/client";
import { PlatformApiError } from "@/lib/platform/api/handler";

const HEX = /^#[0-9A-Fa-f]{6}$/;

export type WorkspaceBrandColourKey = "primaryColor" | "secondaryColor" | "accentColor";

export type WorkspaceBrandingAdminView = {
  logoUrl: string | null;
  brokerageLogoUrl: string | null;
  faviconUrl: string | null;
  websitePortraitUrl: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  accentColor: string | null;
  version: number;
};

const COLOUR_FIELDS: WorkspaceBrandColourKey[] = [
  "primaryColor",
  "secondaryColor",
  "accentColor",
];

function parseColour(
  value: unknown,
  label: string,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (typeof value !== "string") return { ok: false, error: `${label} must be a hex colour.` };
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, value: null };
  if (!HEX.test(trimmed)) return { ok: false, error: `${label} must be a #RRGGBB colour.` };
  return { ok: true, value: trimmed.toUpperCase() };
}

export function parseWorkspaceBrandColours(
  raw: unknown,
):
  | { ok: true; colours: Partial<Record<WorkspaceBrandColourKey, string | null>>; fields: string[] }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Invalid payload." };
  const body = raw as Record<string, unknown>;
  const colours: Partial<Record<WorkspaceBrandColourKey, string | null>> = {};
  const fields: string[] = [];
  const labels: Record<WorkspaceBrandColourKey, string> = {
    primaryColor: "Primary colour",
    secondaryColor: "Secondary colour",
    accentColor: "Accent colour",
  };
  for (const key of COLOUR_FIELDS) {
    if (!(key in body)) continue;
    const parsed = parseColour(body[key], labels[key]);
    if (!parsed.ok) return parsed;
    colours[key] = parsed.value;
    fields.push(key);
  }
  if (fields.length === 0) return { ok: false, error: "Choose a brand colour to update." };
  return { ok: true, colours, fields };
}

export async function loadWorkspaceBrandingForAdmin(
  db: PrismaClient,
  workspaceId: string,
): Promise<WorkspaceBrandingAdminView> {
  const branding = await db.workspaceBranding.findUnique({
    where: { workspaceId },
    select: {
      logoUrl: true,
      brokerageLogoUrl: true,
      faviconUrl: true,
      agentProfilePhotoUrl: true,
      primaryColor: true,
      secondaryColor: true,
      accentColor: true,
      version: true,
    },
  });
  if (!branding) {
    throw new PlatformApiError("Workspace branding not found.", 404, "NOT_FOUND");
  }
  return {
    logoUrl: branding.logoUrl,
    brokerageLogoUrl: branding.brokerageLogoUrl,
    faviconUrl: branding.faviconUrl,
    websitePortraitUrl: branding.agentProfilePhotoUrl,
    primaryColor: branding.primaryColor,
    secondaryColor: branding.secondaryColor,
    accentColor: branding.accentColor,
    version: branding.version,
  };
}

export async function updateWorkspaceBrandColours(
  db: PrismaClient,
  workspaceId: string,
  raw: unknown,
): Promise<{ view: WorkspaceBrandingAdminView; fields: string[] }> {
  const parsed = parseWorkspaceBrandColours(raw);
  if (!parsed.ok) {
    throw new PlatformApiError(parsed.error, 400, "INVALID_BRAND_COLOUR");
  }
  const existing = await db.workspaceBranding.findUnique({
    where: { workspaceId },
    select: { workspaceId: true },
  });
  if (!existing) {
    throw new PlatformApiError("Workspace branding not found.", 404, "NOT_FOUND");
  }
  await db.workspaceBranding.update({
    where: { workspaceId },
    data: {
      ...parsed.colours,
      version: { increment: 1 },
    },
  });
  return {
    view: await loadWorkspaceBrandingForAdmin(db, workspaceId),
    fields: parsed.fields,
  };
}
