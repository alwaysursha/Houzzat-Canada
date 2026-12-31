"use client";

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { presentTransactionPrice } from "@/lib/agent/properties/transaction-price";
import type { AgentListingCard } from "@/lib/agent/properties/types";
import { MAP_MAX_ZOOM, MAP_MIN_ZOOM, OSM_STYLE } from "@/lib/maps/osm-style";

export function AgentPropertiesMap({
  listings,
  onOpen,
}: {
  listings: AgentListingCard[];
  onOpen: (mlsNumber: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OSM_STYLE,
      center: [-79.38, 43.65],
      zoom: 10,
      minZoom: MAP_MIN_ZOOM,
      maxZoom: MAP_MAX_ZOOM,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
    mapRef.current = map;
    return () => {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];

    const points = listings.filter(
      (listing) =>
        typeof listing.lat === "number" &&
        typeof listing.lng === "number" &&
        Number.isFinite(listing.lat) &&
        Number.isFinite(listing.lng),
    );
    if (points.length === 0) return;

    const bounds = new maplibregl.LngLatBounds();
    for (const listing of points) {
      const price = presentTransactionPrice(listing);
      const el = document.createElement("button");
      el.type = "button";
      el.className =
        "rounded-full border border-white bg-teal-700 px-2 py-1 text-[11px] font-semibold text-white shadow";
      el.textContent = price.primaryAmount ?? listing.mlsNumber;
      el.addEventListener("click", (event) => {
        event.stopPropagation();
        onOpen(listing.mlsNumber);
      });
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([listing.lng as number, listing.lat as number])
        .addTo(map);
      markersRef.current.push(marker);
      bounds.extend([listing.lng as number, listing.lat as number]);
    }
    map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 400 });
  }, [listings, onOpen]);

  return <div ref={containerRef} className="h-full min-h-[28rem] w-full" />;
}
