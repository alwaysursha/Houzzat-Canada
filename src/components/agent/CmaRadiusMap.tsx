"use client";

import { useEffect, useRef } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import { OSM_STYLE } from "@/lib/maps/osm-style";

export type CmaMapMarker = {
  lat: number;
  lng: number;
  role: "SOLD" | "ACTIVE" | "CONDITIONAL";
  label: string;
  mlsNumber: string;
  selected: boolean;
};

type RingPoint = { lat: number; lng: number };

const ROLE_COLOR = {
  SOLD: "#0f766e",
  ACTIVE: "#44403c",
  CONDITIONAL: "#b45309",
} as const;

export function CmaRadiusMap({
  lat,
  lng,
  markers,
  mode,
  ring,
  onRingChange,
  onToggle,
}: {
  lat: number;
  lng: number;
  markers: CmaMapMarker[];
  mode: "radius" | "polygon";
  ring: RingPoint[];
  onRingChange?: (ring: RingPoint[]) => void;
  onToggle?: (mlsNumber: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onRingChangeRef = useRef(onRingChange);
  const onToggleRef = useRef(onToggle);
  onRingChangeRef.current = onRingChange;
  onToggleRef.current = onToggle;
  const markerKey = markers
    .map((marker) => `${marker.mlsNumber}:${marker.selected}:${marker.lat}:${marker.lng}`)
    .join("|");
  const ringKey = ring.map((point) => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`).join("|");

  useEffect(() => {
    let map: import("maplibre-gl").Map | undefined;
    let cancelled = false;
    void import("maplibre-gl").then((maplibregl) => {
      if (cancelled || !ref.current) return;
      map = new maplibregl.Map({
        container: ref.current,
        style: OSM_STYLE,
        center: [lng, lat],
        zoom: 13,
      });
      new maplibregl.Marker({ color: "#1c1917" })
        .setLngLat([lng, lat])
        .setPopup(new maplibregl.Popup({ offset: 16 }).setText("Subject"))
        .addTo(map);
      for (const marker of markers) {
        const pin = new maplibregl.Marker({
          color: marker.selected ? ROLE_COLOR[marker.role] : "#a8a29e",
        })
          .setLngLat([marker.lng, marker.lat])
          .setPopup(new maplibregl.Popup({ offset: 16 }).setText(marker.label))
          .addTo(map);
        pin.getElement().addEventListener("click", (event) => {
          event.stopPropagation();
          onToggleRef.current?.(marker.mlsNumber);
        });
      }
      map.on("load", () => {
        if (!map) return;
        map.addSource("boundary", {
          type: "geojson",
          data: ringFeature(ring),
        });
        map.addLayer({
          id: "boundary-fill",
          type: "fill",
          source: "boundary",
          paint: { "fill-color": "#0f766e", "fill-opacity": 0.12 },
        });
        map.addLayer({
          id: "boundary-line",
          type: "line",
          source: "boundary",
          paint: { "line-color": "#0f766e", "line-width": 2 },
        });
      });
      map.on("click", (event) => {
        if (mode !== "polygon") return;
        const next = [...ring, { lng: event.lngLat.lng, lat: event.lngLat.lat }];
        onRingChangeRef.current?.(next);
      });
    });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [lat, lng, markerKey, markers, mode, ring, ringKey]);

  return <div ref={ref} className="h-80 w-full overflow-hidden rounded-xl bg-[#f4f1ea]" />;
}

function ringFeature(ring: RingPoint[]) {
  const coordinates = ring.map((point) => [point.lng, point.lat]);
  if (coordinates.length >= 3) {
    return {
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "Polygon" as const,
        coordinates: [[...coordinates, coordinates[0]!]],
      },
    };
  }
  return {
    type: "Feature" as const,
    properties: {},
    geometry: { type: "LineString" as const, coordinates },
  };
}
