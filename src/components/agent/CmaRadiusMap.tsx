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
  const ringRef = useRef(ring);
  const markersRef = useRef(markers);
  const modeRef = useRef(mode);
  const drawRef = useRef<(() => void) | null>(null);
  const draggingRef = useRef(false);
  const suppressClickRef = useRef(false);
  onRingChangeRef.current = onRingChange;
  onToggleRef.current = onToggle;
  ringRef.current = ring;
  markersRef.current = markers;
  modeRef.current = mode;
  const markerKey = markers
    .map((marker) => `${marker.mlsNumber}:${marker.selected}:${marker.lat}:${marker.lng}`)
    .join("|");
  const ringKey = ring.map((point) => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`).join("|");

  useEffect(() => {
    let map: import("maplibre-gl").Map | undefined;
    let cancelled = false;
    const handles: import("maplibre-gl").Marker[] = [];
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
      const draw = () => {
        if (!map || draggingRef.current) return;
        for (const handle of handles) handle.remove();
        handles.length = 0;
        for (const marker of markersRef.current) {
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
          handles.push(pin);
        }
        if (modeRef.current === "polygon") {
          ringRef.current.forEach((point, index) => {
            const vertex = new maplibregl.Marker({ color: "#0f766e", draggable: false })
              .setLngLat([point.lng, point.lat])
              .addTo(map!);
            const element = vertex.getElement();
            element.style.touchAction = "none";
            element.addEventListener("click", (event) => {
              event.stopPropagation();
            });
            element.addEventListener("pointerdown", (event) => {
              if (!map) return;
              event.preventDefault();
              event.stopPropagation();
              draggingRef.current = true;
              map.dragPan.disable();
              const pointerId = event.pointerId;
              const move = (moveEvent: PointerEvent) => {
                if (moveEvent.pointerId !== pointerId || !map) return;
                const rect = map.getCanvas().getBoundingClientRect();
                const position = map.unproject([
                  moveEvent.clientX - rect.left,
                  moveEvent.clientY - rect.top,
                ]);
                vertex.setLngLat(position);
                const live = ringRef.current.map((item, itemIndex) =>
                  itemIndex === index ? { lng: position.lng, lat: position.lat } : item,
                );
                const source = map.getSource("boundary") as import("maplibre-gl").GeoJSONSource | undefined;
                source?.setData(ringFeature(live));
              };
              const finish = (endEvent: PointerEvent) => {
                if (endEvent.pointerId !== pointerId) return;
                window.removeEventListener("pointermove", move);
                window.removeEventListener("pointerup", finish);
                window.removeEventListener("pointercancel", finish);
                draggingRef.current = false;
                suppressClickRef.current = true;
                map?.dragPan.enable();
                const position = vertex.getLngLat();
                onRingChangeRef.current?.(
                  ringRef.current.map((item, itemIndex) =>
                    itemIndex === index ? { lng: position.lng, lat: position.lat } : item,
                  ),
                );
              };
              window.addEventListener("pointermove", move);
              window.addEventListener("pointerup", finish);
              window.addEventListener("pointercancel", finish);
            });
            handles.push(vertex);
          });
        }
        if (map.isStyleLoaded()) {
          const source = map.getSource("boundary") as import("maplibre-gl").GeoJSONSource | undefined;
          source?.setData(ringFeature(modeRef.current === "polygon" ? ringRef.current : []));
        }
      };
      drawRef.current = draw;
      const ensureBoundary = () => {
        if (!map || cancelled || !map.isStyleLoaded() || map.getSource("boundary")) return;
        map.addSource("boundary", { type: "geojson", data: ringFeature([]) });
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
      };
      const boot = () => {
        if (!map || cancelled) return;
        ensureBoundary();
        draw();
      };
      map.on("load", boot);
      map.on("idle", () => {
        if (!map || cancelled || draggingRef.current) return;
        if (handles.length === 0) {
          boot();
          return;
        }
        ensureBoundary();
        if (!map.isStyleLoaded()) return;
        const source = map.getSource("boundary") as import("maplibre-gl").GeoJSONSource | undefined;
        source?.setData(ringFeature(modeRef.current === "polygon" ? ringRef.current : []));
      });
      if (map.isStyleLoaded()) boot();
      map.on("click", (event) => {
        if (suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        if (modeRef.current !== "polygon") return;
        const target = event.originalEvent.target;
        if (target instanceof Element && target.closest(".maplibregl-marker")) return;
        onRingChangeRef.current?.([
          ...ringRef.current,
          { lng: event.lngLat.lng, lat: event.lngLat.lat },
        ]);
      });
    });
    return () => {
      cancelled = true;
      drawRef.current = null;
      map?.remove();
    };
  }, [lat, lng]);

  useEffect(() => {
    drawRef.current?.();
  }, [markerKey, ringKey, mode]);

  return <div ref={ref} className="h-80 w-full overflow-hidden rounded-xl bg-[#f4f1ea]" />;
}

function ringFeature(ring: RingPoint[]) {
  if (ring.length < 2) {
    return { type: "FeatureCollection" as const, features: [] };
  }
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
