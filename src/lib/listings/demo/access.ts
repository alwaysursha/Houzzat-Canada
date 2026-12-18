/**
 * Demo inventory follows the saved mode for this workspace.
 * Public pages on that workspace's own domain receive it immediately.
 * Other workspaces, NONE, and LIVE_MLS do not.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { autocompleteDemoListings, demoHomeRails, demoListingsNear, searchDemoListings } from "@/lib/listings/demo/query";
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

export async function demoHomeRailsForRequest(request: Request, workspaceId: string) {
  const mode = await readWorkspaceListingInventoryMode(workspaceId);
  if (!demoInventoryAllowed({ mode, workspaceId })) return null;
  const url = new URL(request.url);
  const cities = url.searchParams.get("cities")?.split("|").map((city) => city.trim()).filter(Boolean);
  const limit = Number(url.searchParams.get("limit") ?? "12");
  return demoHomeRails({ cities, limit: Number.isFinite(limit) ? limit : 12 });
}

export async function demoSearchForRequest(request: Request, workspaceId: string, params: ListingSearchParams) {
  const mode = await readWorkspaceListingInventoryMode(workspaceId);
  if (!demoInventoryAllowed({ mode, workspaceId })) return null;
  return searchDemoListings(params);
}

export async function demoAutocompleteForRequest(
  workspaceId: string,
  query: string,
  options?: { empty?: boolean; transactionType?: "SALE" | "LEASE" },
) {
  const mode = await readWorkspaceListingInventoryMode(workspaceId);
  if (!demoInventoryAllowed({ mode, workspaceId })) return null;
  return autocompleteDemoListings(query, options);
}

export async function demoNearForPreview(input: {
  workspaceId: string;
  mode: ListingInventoryMode;
  lat: number;
  lng: number;
}) {
  if (!demoInventoryAllowed(input)) return [];
  return demoListingsNear({ lat: input.lat, lng: input.lng });
}

export async function demoListingForServerPreview(workspaceId: string, mlsNumber: string) {
  const mode = await readWorkspaceListingInventoryMode(workspaceId);
  if (!demoInventoryAllowed({ mode, workspaceId })) return null;
  return demoListingByNumber(mlsNumber);
}
