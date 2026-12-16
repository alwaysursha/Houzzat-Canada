/**
 * Radius and drawn-boundary search areas.
 * A polygon limits the query box and the kept rows. It does not relax
 * sold-date, property-type, or authorization rules.
 */

import { bboxFromRadiusKm, type GeoBox } from "@/lib/cma/candidate-pool";

export type LngLat = { lng: number; lat: number };

export type SearchBoundary =
  | { mode: "radius" }
  | { mode: "polygon"; ring: LngLat[] };

export function polygonBBox(ring: LngLat[]): GeoBox | null {
  if (ring.length < 3) return null;
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  for (const point of ring) {
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return null;
    if (point.lat < -90 || point.lat > 90 || point.lng < -180 || point.lng > 180) {
      return null;
    }
    south = Math.min(south, point.lat);
    north = Math.max(north, point.lat);
    west = Math.min(west, point.lng);
    east = Math.max(east, point.lng);
  }
  if (!(south < north) || !(west < east)) return null;
  return { south, north, west, east };
}

/** Ray cast. The ring does not need to repeat its first point. */
export function pointInPolygon(lat: number, lng: number, ring: LngLat[]): boolean {
  if (ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i]!.lat;
    const xi = ring[i]!.lng;
    const yj = ring[j]!.lat;
    const xj = ring[j]!.lng;
    const crosses = yi > lat !== yj > lat;
    if (!crosses) continue;
    const xCross = ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (lng < xCross) inside = !inside;
  }
  return inside;
}

export function searchBox(input: {
  boundary: SearchBoundary | null | undefined;
  lat: number;
  lng: number;
  radiusKm: number;
}): { box: GeoBox; polygon: LngLat[] | null } | { error: string } {
  if (input.boundary?.mode === "polygon") {
    const box = polygonBBox(input.boundary.ring);
    if (!box) return { error: "Draw at least three points for the search boundary." };
    return { box, polygon: input.boundary.ring };
  }
  return {
    box: bboxFromRadiusKm(input.lat, input.lng, input.radiusKm),
    polygon: null,
  };
}

export function boundaryNote(input: {
  polygon: boolean;
  stage: 1 | 2 | 3;
  maxKm: number;
  maxSoldAgeDays: number;
  requested?: number;
  found?: number;
  firstPassFound?: number;
  propertyType?: string;
}): string {
  const found = input.found;
  const requested = input.requested;
  const reached =
    requested != null && found != null && found >= requested;
  const typeNote = input.propertyType
    ? ` Subject category remained ${input.propertyType}. The property category was not changed between stages.`
    : " The property category was not changed between stages.";
  if (!input.polygon) {
    if (input.stage <= 1) {
      if (requested != null && found != null && !reached) {
        return `Searched ${input.maxKm} km and ${input.maxSoldAgeDays} days and found ${found} sold comparables. ${requested} were requested. Expansion is off, so the search stopped.${typeNote}`;
      }
      if (requested != null && found != null) {
        return `Searched ${input.maxKm} km and ${input.maxSoldAgeDays} days and found ${found} sold comparables, which meets the requested ${requested}. No filters were relaxed.${typeNote}`;
      }
      return `Searched ${input.maxKm} km and ${input.maxSoldAgeDays} days. No filters were relaxed.`;
    }
    const first =
      input.firstPassFound != null
        ? `The first search found ${input.firstPassFound} sold comparables`
        : "The tighter search found fewer sold comparables than requested";
    if (reached) {
      return `${first}, short of ${requested}. The permitted expansion stages ran through ${input.maxKm} km and ${input.maxSoldAgeDays} days and found ${found}. Expansion stopped because the requested count was reached.${typeNote}`;
    }
    return `Requested ${requested ?? "the selected number of"} sold comparables. ${first}. The permitted expansion stages ran through ${input.maxKm} km and ${input.maxSoldAgeDays} days and found ${found ?? 0}. Expansion stopped because no further stage is permitted.${typeNote}`;
  }
  if (input.stage <= 1) {
    return `Searched inside the drawn boundary and ${input.maxSoldAgeDays} days. The boundary was not expanded.${typeNote}`;
  }
  const count =
    found != null && requested != null
      ? ` Found ${found} of ${requested} requested sold comparables.`
      : "";
  return `The sold-date window expanded to ${input.maxSoldAgeDays} days inside the same drawn boundary.${count} The boundary was not expanded.${typeNote}`;
}
