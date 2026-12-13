"use client";

import { useEffect, useRef } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import { OSM_STYLE } from "@/lib/maps/osm-style";

type Marker = {
  lat: number;
  lng: number;
  role: "SUBJECT" | "SOLD" | "ACTIVE" | "CONDITIONAL";
  label: string;
};

const COLORS: Record<Marker["role"], string> = {
  SUBJECT: "#1c1917",
  SOLD: "#0f766e",
  ACTIVE: "#44403c",
  CONDITIONAL: "#b45309",
};

export function CmaRadiusMap({
  lat,
  lng,
  markers,
}: {
  lat: number;
  lng: number;
  markers: Marker[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const markerKey = markers.map((marker) => `${marker.role}:${marker.lat}:${marker.lng}`).join("|");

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
      new maplibregl.Marker({ color: COLORS.SUBJECT })
        .setLngLat([lng, lat])
        .addTo(map);
      for (const marker of markers) {
        new maplibregl.Marker({ color: COLORS[marker.role] })
          .setLngLat([marker.lng, marker.lat])
          .setPopup(new maplibregl.Popup({ offset: 16 }).setText(marker.label))
          .addTo(map);
      }
    });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [lat, lng, markerKey, markers]);

  return <div ref={ref} className="h-72 w-full overflow-hidden rounded-xl bg-[#f4f1ea]" />;
}
