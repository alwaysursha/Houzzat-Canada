/**
 * Type an MLS number or the start of an address. Choosing a result
 * previews it. Share listing is the only action that sends the card.
 */

import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { mobileApiClient } from "../api/client";
import { formatListingPrice, unwrapPropertiesSearch } from "../lib/property-response";
import type { MobileListingCard } from "../types/property";

function looksLikeMls(value: string): boolean {
  return /^[A-Za-z]{0,5}\d[\w-]*$/.test(value) && !value.includes(" ");
}

async function loadListings(path: string): Promise<MobileListingCard[]> {
  const res = await mobileApiClient.get(path, { cache: "reload" });
  if (!res.ok) return [];
  return unwrapPropertiesSearch(res.data).listings;
}

export function ChatPropertySuggest({
  onSend,
  sending,
  error,
}: {
  onSend: (listing: MobileListingCard) => void;
  sending: boolean;
  error?: string | null;
}) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<MobileListingCard[]>([]);
  const [selected, setSelected] = useState<MobileListingCard | null>(null);
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      setBusy(false);
      return;
    }
    const id = requestId.current + 1;
    requestId.current = id;
    const timer = setTimeout(() => {
      void (async () => {
        setBusy(true);
        const jobs: Promise<MobileListingCard[]>[] = [];
        if (looksLikeMls(q)) {
          jobs.push(loadListings(`/properties/search?mode=prefix&q=${encodeURIComponent(q)}&limit=8`));
        }
        if (q.length >= 3) {
          jobs.push(loadListings(`/properties/search?q=${encodeURIComponent(q)}&limit=8`));
        }
        const groups = await Promise.all(jobs);
        if (requestId.current !== id) return;
        const seen = new Set<string>();
        const merged: MobileListingCard[] = [];
        for (const group of groups) {
          for (const listing of group) {
            const key = listing.mlsNumber.toUpperCase();
            if (seen.has(key)) continue;
            seen.add(key);
            merged.push(listing);
          }
        }
        setHits(merged.slice(0, 6));
        setBusy(false);
      })();
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <View style={styles.panel}>
      {!selected && busy ? (
        <View style={styles.pad}>
          <ActivityIndicator color="#0F6B4C" />
        </View>
      ) : null}
      {!selected && !busy && query.trim().length >= 2 && hits.length === 0 ? (
        <Text style={styles.empty}>No matching properties.</Text>
      ) : null}
      {!selected && query.trim().length < 2 ? (
        <Text style={styles.empty}>Start typing an MLS number or street address.</Text>
      ) : null}
      {selected ? (
        <View>
          <ListingRow listing={selected} />
          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.backBtn}
              disabled={sending}
              onPress={() => setSelected(null)}
              accessibilityRole="button"
              accessibilityLabel="Back to property search"
            >
              <Text style={styles.backText}>Back</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.shareBtn}
              disabled={sending}
              onPress={() => onSend(selected)}
              accessibilityRole="button"
              accessibilityLabel="Share listing"
            >
              <Text style={styles.shareText}>{sending ? "Sharing…" : "Share listing"}</Text>
            </TouchableOpacity>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </View>
      ) : (
      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
        {hits.map((listing) => (
          <TouchableOpacity
            key={listing.mlsNumber}
            disabled={sending}
            onPress={() => setSelected(listing)}
            accessibilityRole="button"
            accessibilityLabel={`Select ${listing.addressLine}`}
          >
            <ListingRow listing={listing} />
          </TouchableOpacity>
        ))}
      </ScrollView>
      )}
      <TextInput
        style={styles.input}
        value={query}
        onChangeText={(value) => {
          setQuery(value);
          setSelected(null);
        }}
        placeholder="MLS number or address"
        placeholderTextColor="#94A3B8"
        autoCapitalize="characters"
        autoCorrect={false}
      />
    </View>
  );
}

function ListingRow({ listing }: { listing: MobileListingCard }) {
  return (
    <View style={styles.card}>
      {listing.primaryImageUrl ? (
        <Image source={{ uri: listing.primaryImageUrl }} style={styles.photo} />
      ) : (
        <View style={styles.photo} />
      )}
      <View style={styles.copy}>
        <Text style={styles.price}>
          {formatListingPrice(listing.listPrice, listing.transactionType)}
        </Text>
        <Text style={styles.address} numberOfLines={1}>{listing.addressLine}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          {listing.city} · {listing.beds} bd · {listing.baths} ba · {listing.mlsNumber}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    maxHeight: 280,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D7E8DF",
    borderRadius: 12,
    padding: 8,
    gap: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: "#D7E8DF",
    borderRadius: 8,
    backgroundColor: "#F7FBFA",
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: "#12241C",
  },
  list: {
    maxHeight: 210,
  },
  card: {
    flexDirection: "row",
    gap: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    padding: 8,
    marginBottom: 8,
    backgroundColor: "#FFFFFF",
  },
  actions: {
    flexDirection: "row",
    gap: 8,
  },
  backBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D8DEE6",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },
  backText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1E2A38",
  },
  shareBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0F6B4C",
  },
  shareText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  error: {
    marginTop: 8,
    fontSize: 12,
    fontWeight: "600",
    color: "#B45309",
  },
  photo: {
    width: 72,
    height: 56,
    borderRadius: 8,
    backgroundColor: "#EEF8F3",
  },
  copy: {
    flex: 1,
    justifyContent: "center",
  },
  price: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0F6B4C",
  },
  address: {
    marginTop: 1,
    fontSize: 13,
    fontWeight: "700",
    color: "#12241C",
  },
  meta: {
    marginTop: 2,
    fontSize: 11,
    color: "#64748B",
  },
  empty: {
    fontSize: 12,
    color: "#64748B",
    paddingHorizontal: 4,
  },
  pad: {
    paddingVertical: 8,
  },
});
