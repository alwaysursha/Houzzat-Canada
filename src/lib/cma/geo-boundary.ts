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
}): string {
  if (!input.polygon) {
    if (input.stage <= 1) {
      return `Searched ${input.maxKm} km and ${input.maxSoldAgeDays} days. No filters were relaxed.`;
    }
    return `Fewer than 3 sold comparables matched the tighter search, so it expanded to ${input.maxKm} km and ${input.maxSoldAgeDays} days.`;
  }
  if (input.stage <= 1) {
    return `Searched inside the drawn boundary and ${input.maxSoldAgeDays} days. The boundary was not expanded.`;
  }
  return `Fewer than 3 sold comparables matched, so the sold-date window expanded to ${input.maxSoldAgeDays} days inside the same drawn boundary.`;
}
