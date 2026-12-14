/**
 * Phone map for comparable search. Radius and polygon modes share one WebView.
 * Vertex drags and marker taps are posted back to the studio screen.
 */

import React, { useMemo, useRef } from "react";
import { WebView } from "react-native-webview";

export type CmaMapMarker = {
  lat: number;
  lng: number;
  role: "SOLD" | "ACTIVE" | "CONDITIONAL";
  label: string;
  mlsNumber: string;
  selected: boolean;
};

type RingPoint = { lat: number; lng: number };

type MapMessage =
  | { type: "add"; lat: number; lng: number }
  | { type: "move"; index: number; lat: number; lng: number }
  | { type: "toggle"; mlsNumber: string };

export function CmaStudioMap({
  lat,
  lng,
  mode,
  ring,
  markers,
  onRingChange,
  onToggle,
}: {
  lat: number;
  lng: number;
  mode: "radius" | "polygon";
  ring: RingPoint[];
  markers: CmaMapMarker[];
  onRingChange: (ring: RingPoint[]) => void;
  onToggle: (mlsNumber: string) => void;
}) {
  const webRef = useRef<WebView>(null);
  const ringRef = useRef(ring);
  ringRef.current = ring;
  const html = useMemo(
    () => mapHtml({ lat, lng, mode, ring, markers }),
    [lat, lng, mode, ring, markers],
  );

  return (
    <WebView
      ref={webRef}
      originWhitelist={["*"]}
      source={{ html }}
      scrollEnabled={false}
      nestedScrollEnabled
      style={{ height: 280, borderRadius: 12, backgroundColor: "#f4f1ea" }}
      onMessage={(event) => {
        const message = parseMessage(event.nativeEvent.data);
        if (!message) return;
        if (message.type === "add" && mode === "polygon") {
          onRingChange([...ringRef.current, { lat: message.lat, lng: message.lng }]);
          return;
        }
        if (message.type === "move" && mode === "polygon") {
          onRingChange(
            ringRef.current.map((point, index) =>
              index === message.index ? { lat: message.lat, lng: message.lng } : point,
            ),
          );
          return;
        }
        if (message.type === "toggle") onToggle(message.mlsNumber);
      }}
    />
  );
}

function parseMessage(raw: string): MapMessage | null {
  try {
    const value = JSON.parse(raw) as MapMessage;
    if (value.type === "add" || value.type === "move" || value.type === "toggle") return value;
    return null;
  } catch {
    return null;
  }
}

function mapHtml(input: {
  lat: number;
  lng: number;
  mode: "radius" | "polygon";
  ring: RingPoint[];
  markers: CmaMapMarker[];
}): string {
  const payload = JSON.stringify(input).split("<").join("\\u003c");
  return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
<link href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css" rel="stylesheet" />
<style>html,body,#map{margin:0;height:100%;background:#f4f1ea}.maplibregl-marker{touch-action:none;cursor:grab}</style>
</head><body><div id="map"></div>
<script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
<script>
const state = ${payload};
const colors = { SOLD: "#0f766e", ACTIVE: "#44403c", CONDITIONAL: "#b45309" };
function post(body) { window.ReactNativeWebView.postMessage(JSON.stringify(body)); }
const map = new maplibregl.Map({
  container: "map",
  style: "https://tiles.openfreemap.org/styles/liberty",
  center: [state.lng, state.lat],
  zoom: 13
});
let boundaryReady = false;
function drawBoundary() {
  if (boundaryReady || !map.isStyleLoaded()) return;
  boundaryReady = true;
  new maplibregl.Marker({ color: "#1c1917" }).setLngLat([state.lng, state.lat]).addTo(map);
  state.markers.forEach(function (marker) {
    const pin = new maplibregl.Marker({ color: marker.selected ? colors[marker.role] : "#a8a29e" })
      .setLngLat([marker.lng, marker.lat]).addTo(map);
    pin.getElement().addEventListener("click", function (event) {
      event.stopPropagation();
      post({ type: "toggle", mlsNumber: marker.mlsNumber });
    });
  });
  const coordinates = state.ring.map(function (point) { return [point.lng, point.lat]; });
  const geometry = coordinates.length >= 3
    ? { type: "Polygon", coordinates: [coordinates.concat([coordinates[0]])] }
    : { type: "LineString", coordinates: coordinates };
  map.addSource("boundary", { type: "geojson", data: { type: "Feature", properties: {}, geometry: geometry } });
  map.addLayer({ id: "boundary-fill", type: "fill", source: "boundary", paint: { "fill-color": "#0f766e", "fill-opacity": 0.12 } });
  map.addLayer({ id: "boundary-line", type: "line", source: "boundary", paint: { "line-color": "#0f766e", "line-width": 2 } });
  if (state.mode === "polygon") {
    state.ring.forEach(function (point, index) {
      const vertex = new maplibregl.Marker({ color: "#0f766e" }).setLngLat([point.lng, point.lat]).addTo(map);
      const element = vertex.getElement();
      element.addEventListener("click", function (event) { event.stopPropagation(); });
      element.addEventListener("pointerdown", function (event) {
        event.preventDefault();
        event.stopPropagation();
        map.dragPan.disable();
        const pointerId = event.pointerId;
        function move(moveEvent) {
          if (moveEvent.pointerId !== pointerId) return;
          const rect = map.getCanvas().getBoundingClientRect();
          const position = map.unproject([moveEvent.clientX - rect.left, moveEvent.clientY - rect.top]);
          vertex.setLngLat(position);
          const coordinates = state.ring.map(function (item, itemIndex) {
            return itemIndex === index ? [position.lng, position.lat] : [item.lng, item.lat];
          });
          const geometry = coordinates.length >= 3
            ? { type: "Polygon", coordinates: [coordinates.concat([coordinates[0]])] }
            : { type: "LineString", coordinates: coordinates };
          const source = map.getSource("boundary");
          if (source) source.setData({ type: "Feature", properties: {}, geometry: geometry });
        }
        function finish(endEvent) {
          if (endEvent.pointerId !== pointerId) return;
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", finish);
          window.removeEventListener("pointercancel", finish);
          map.dragPan.enable();
          const position = vertex.getLngLat();
          state.ring[index] = { lat: position.lat, lng: position.lng };
          post({ type: "move", index: index, lat: position.lat, lng: position.lng });
        }
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", finish);
        window.addEventListener("pointercancel", finish);
      });
    });
  }
}
map.on("load", drawBoundary);
if (map.isStyleLoaded()) drawBoundary();
map.on("click", function (event) {
  if (state.mode !== "polygon") return;
  const target = event.originalEvent.target;
  if (target && target.closest && target.closest(".maplibregl-marker")) return;
  post({ type: "add", lat: event.lngLat.lat, lng: event.lngLat.lng });
});
</script></body></html>`;
}
