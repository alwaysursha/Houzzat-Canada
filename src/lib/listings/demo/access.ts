/**
 * Demo inventory is visible only inside an authorized owner preview
 * for a workspace whose inventory mode is DEMO.
 * Public requests, other workspaces, and live MLS searches never receive it.
 */
import { cookies } from "next/headers";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  OWNER_TEMPLATE_PREVIEW_COOKIE,
  verifyOwnerTemplatePreviewCookie,
} from "@/lib/tenancy/owner-template-preview";
import { demoHomeRails, demoListingsNear, searchDemoListings } from "@/lib/listings/demo/query";
import { demoListingByNumber } from "@/lib/listings/demo/catalog";
import {
  type ListingInventoryMode,
  demoInventoryAllowed,
  isMissingInventorySchemaSignal,
  parseListingInventoryMode,
} from "@/lib/listings/demo/policy";
import type { ListingSearchParams } from "@/lib/listings/types";

export { demoInventoryAllowed, parseListingInventoryMode };
export type { ListingInventoryMode };

export function previewWorkspaceIdFromCookie(raw: string | null | undefined): string | null {
  return verifyOwnerTemplatePreviewCookie(raw)?.workspaceId ?? null;
}

export function isMissingInventorySchemaError(error: unknown): boolean {
  const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : null;
  const message = error instanceof Error ? error.message : "";
  return isMissingInventorySchemaSignal(code, message);
}

export async function readWorkspaceListingInventoryMode(workspaceId: string): Promise<ListingInventoryMode> {
  try {
    const row = await prisma.workspaceListingInventorySetting.findUnique({
      where: { workspaceId },
      select: { mode: true },
    });
    return row?.mode ?? "NONE";
  } catch (error) {
    if (isMissingInventorySchemaError(error)) return "NONE";
    throw error;
  }
}

function cookieFromHeader(header: string | null): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === OWNER_TEMPLATE_PREVIEW_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export async function demoHomeRailsForRequest(request: Request, workspaceId: string) {
  const mode = await readWorkspaceListingInventoryMode(workspaceId);
  const previewWorkspaceId = previewWorkspaceIdFromCookie(cookieFromHeader(request.headers.get("cookie")));
  if (!demoInventoryAllowed({ mode, workspaceId, previewWorkspaceId })) return null;
  const url = new URL(request.url);
  const cities = url.searchParams.get("cities")?.split("|").map((city) => city.trim()).filter(Boolean);
  const limit = Number(url.searchParams.get("limit") ?? "12");
  return demoHomeRails({ cities, limit: Number.isFinite(limit) ? limit : 12 });
}

export async function demoSearchForRequest(request: Request, workspaceId: string, params: ListingSearchParams) {
  const mode = await readWorkspaceListingInventoryMode(workspaceId);
  const previewWorkspaceId = previewWorkspaceIdFromCookie(cookieFromHeader(request.headers.get("cookie")));
  if (!demoInventoryAllowed({ mode, workspaceId, previewWorkspaceId })) return null;
  return searchDemoListings(params);
}

export async function demoNearForPreview(input: {
  workspaceId: string;
  previewWorkspaceId: string | null;
  mode: ListingInventoryMode;
  lat: number;
  lng: number;
}) {
  if (!demoInventoryAllowed(input)) return [];
  return demoListingsNear({ lat: input.lat, lng: input.lng });
}

export async function demoListingForServerPreview(workspaceId: string, mlsNumber: string) {
  const mode = await readWorkspaceListingInventoryMode(workspaceId);
  const jar = await cookies();
  const previewWorkspaceId = previewWorkspaceIdFromCookie(jar.get(OWNER_TEMPLATE_PREVIEW_COOKIE)?.value);
  if (!demoInventoryAllowed({ mode, workspaceId, previewWorkspaceId })) return null;
  return demoListingByNumber(mlsNumber);
}
