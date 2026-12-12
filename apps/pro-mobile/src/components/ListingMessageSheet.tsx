/**
 * Send one listing into an existing lead's in-app chat.
 * View overlay, not an RN Modal, so it can sit on the property detail portal.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { mobileApiClient } from "../api/client";
import { formatPhoneDisplay } from "../lib/phone-display";
import { withQuery } from "../lib/query-string";
import type { LeadsResponseData, MobileLeadSummary } from "../types/lead";

type ListingMessageSheetProps = {
  visible: boolean;
  mlsNumber: string;
  onClose: () => void;
};

function leadDisplayName(lead: MobileLeadSummary): string {
  return (
    lead.customer?.name?.trim() ||
    lead.customer?.email?.trim() ||
    formatPhoneDisplay(lead.customer?.phone) ||
    "Lead"
  );
}

export function ListingMessageSheet({
  visible,
  mlsNumber,
  onClose,
}: ListingMessageSheetProps) {
  const [search, setSearch] = useState("");
  const [leads, setLeads] = useState<MobileLeadSummary[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = useCallback(() => {
    setSearch("");
    setLeads([]);
    setSelectedLeadId(null);
    setSending(false);
    setError(null);
  }, []);

  useEffect(() => {
    if (!visible) reset();
  }, [visible, reset]);

  const fetchLeads = useCallback(async (q: string) => {
    setLeadsLoading(true);
    setError(null);
    try {
      const endpoint = withQuery("/leads", {
        limit: "25",
        search: q.trim() || undefined,
      });
      const res = await mobileApiClient.get<unknown>(endpoint);
      if (!res.ok) {
        setError(res.message || "Could not load leads");
        return;
      }
      const raw = res.data as { data?: LeadsResponseData; leads?: MobileLeadSummary[] };
      const list = raw?.data?.leads ?? (raw as LeadsResponseData)?.leads ?? [];
      setLeads(list);
    } finally {
      setLeadsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      void fetchLeads(search);
    }, search.trim() ? 280 : 0);
    return () => clearTimeout(timer);
  }, [visible, search, fetchLeads]);

  const send = async () => {
    if (!selectedLeadId || sending || !mlsNumber.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await mobileApiClient.post<unknown>(
        `/leads/${encodeURIComponent(selectedLeadId)}/conversation/listing-share`,
        {
          mlsNumber: mlsNumber.trim(),
          idempotencyKey: `m-${mlsNumber.trim()}-${Date.now()}`,
        },
      );
      if (!res.ok) {
        setError(res.message || "Could not send this listing in chat.");
        return;
      }
      Alert.alert("Listing sent", "The listing was sent in the lead's chat.");
      onClose();
    } finally {
      setSending(false);
    }
  };

  if (!visible) return null;

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <Text style={styles.title}>Message listing</Text>
        <Text style={styles.subtitle}>Choose an existing lead. This sends through chat.</Text>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search name, email, phone…"
          placeholderTextColor="#94A3B8"
          style={styles.search}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {leadsLoading ? (
          <View style={styles.loader}>
            <ActivityIndicator color="#0F766E" />
          </View>
        ) : (
          <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
            {leads.length === 0 ? (
              <Text style={styles.empty}>No leads found.</Text>
            ) : (
              leads.map((lead) => {
                const active = selectedLeadId === lead.id;
                const phone = formatPhoneDisplay(lead.customer?.phone);
                return (
                  <TouchableOpacity
                    key={lead.id}
                    style={[styles.row, active && styles.rowActive]}
                    onPress={() => setSelectedLeadId(lead.id)}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.name}>{leadDisplayName(lead)}</Text>
                    <Text style={styles.meta}>
                      {lead.customer?.email?.trim() || "No email"}
                      {phone ? ` · ${phone}` : ""}
                    </Text>
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        )}
        <TouchableOpacity
          style={[styles.send, (!selectedLeadId || sending) && styles.sendDisabled]}
          disabled={!selectedLeadId || sending}
          onPress={() => void send()}
        >
          <Text style={styles.sendText}>{sending ? "Sending…" : "Send in chat"}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.cancel} onPress={onClose}>
          <Text style={styles.cancelText}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    zIndex: 50,
    elevation: 50,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
  },
  sheet: {
    maxHeight: "78%",
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 24,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#CBD5E1",
    marginBottom: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1E2A38",
  },
  subtitle: {
    marginTop: 4,
    marginBottom: 12,
    fontSize: 13,
    color: "#64748B",
  },
  search: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: "#1E2A38",
    marginBottom: 8,
  },
  error: {
    color: "#BC3541",
    fontSize: 13,
    marginBottom: 8,
  },
  loader: {
    marginVertical: 24,
    alignItems: "center",
  },
  list: {
    maxHeight: 280,
  },
  empty: {
    color: "#64748B",
    paddingVertical: 16,
  },
  row: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  rowActive: {
    backgroundColor: "#F0FDFA",
  },
  name: {
    fontSize: 15,
    fontWeight: "600",
    color: "#1E2A38",
  },
  meta: {
    marginTop: 2,
    fontSize: 12,
    color: "#64748B",
  },
  send: {
    marginTop: 12,
    backgroundColor: "#0F766E",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  sendDisabled: {
    opacity: 0.45,
  },
  sendText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 15,
  },
  cancel: {
    paddingVertical: 12,
    alignItems: "center",
  },
  cancelText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#64748B",
  },
});
