import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { WebView } from "react-native-webview";

type MapListing = {
  mlsNumber: string;
  lat?: number | null;
  lng?: number | null;
  addressLine: string;
  listPrice: number;
};

function usable(listing: MapListing): listing is MapListing & { lat: number; lng: number } {
  return (
    typeof listing.lat === "number" &&
    typeof listing.lng === "number" &&
    Number.isFinite(listing.lat) &&
    Number.isFinite(listing.lng) &&
    !(listing.lat === 0 && listing.lng === 0)
  );
}

export function PropertyResultsMap({
  listings,
  onOpen,
}: {
  listings: MapListing[];
  onOpen: (mlsNumber: string) => void;
}) {
  const pins = listings.filter(usable);
  if (pins.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>
          These results do not include map coordinates. The list is still available.
        </Text>
      </View>
    );
  }
  const payload = JSON.stringify(
    pins.map((pin) => ({
      mls: pin.mlsNumber,
      lat: pin.lat,
      lng: pin.lng,
      label: pin.addressLine,
    })),
  );
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#map{height:100%;margin:0}</style></head><body><div id="map"></div>
<script>
const pins = ${payload};
const map = L.map('map');
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: 'OpenStreetMap' }).addTo(map);
const bounds = [];
pins.forEach((pin) => {
  const marker = L.marker([pin.lat, pin.lng]).addTo(map);
  marker.bindPopup(pin.label);
  marker.on('click', () => window.ReactNativeWebView.postMessage(pin.mls));
  bounds.push([pin.lat, pin.lng]);
});
map.fitBounds(bounds, { padding: [24, 24] });
</script></body></html>`;
  return (
    <View style={styles.map}>
      <Text style={styles.note}>
        Markers use coordinates already in the search results. This is not a draw-area or map-bounds search.
      </Text>
      <WebView
        originWhitelist={["*"]}
        source={{ html }}
        onMessage={(event) => onOpen(event.nativeEvent.data)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  note: { paddingHorizontal: 16, paddingVertical: 8, color: "#475569", fontSize: 12 },
  empty: { padding: 24 },
  emptyText: { color: "#475569", fontSize: 14, lineHeight: 20 },
});
