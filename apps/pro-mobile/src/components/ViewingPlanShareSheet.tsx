import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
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

type ViewingPlanShareSheetProps = {
  visible: boolean;
  plannerLeadId: string;
  channel: "crm_email" | "crm_chat";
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

export function ViewingPlanShareSheet({
  visible,
  plannerLeadId,
  channel,
  onClose,
}: ViewingPlanShareSheetProps) {
  const [search, setSearch] = useState("");
  const [leads, setLeads] = useState<MobileLeadSummary[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emailMode = channel === "crm_email";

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
      const res = await mobileApiClient.get<unknown>(
        withQuery("/leads", { limit: "25", search: q.trim() || undefined }),
      );
      if (!res.ok) {
        setError(res.message || "Could not load leads");
        return;
      }
      const raw = res.data as { data?: LeadsResponseData; leads?: MobileLeadSummary[] };
      setLeads(raw?.data?.leads ?? raw?.leads ?? []);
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
    if (!selectedLeadId || sending) return;
    const lead = leads.find((item) => item.id === selectedLeadId);
    if (emailMode && !lead?.customer?.email?.trim()) {
      setError("This lead has no email address.");
      return;
    }
    if (!emailMode && lead?.customer?.accountLinked === false) {
      setError("In-system messaging is unavailable for this lead.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await mobileApiClient.post<unknown>(
        `/leads/${encodeURIComponent(plannerLeadId)}/viewings-planner/share-activity`,
        { channel, targetLeadId: selectedLeadId },
      );
      if (!res.ok) {
        setError(res.message || "Could not share this viewing plan.");
        return;
      }
      Alert.alert(
        emailMode ? "Viewing plan emailed" : "Viewing plan sent",
        emailMode
          ? "The viewing plan was sent through HouzzatPRO email."
          : "The viewing plan was sent in the lead's chat.",
      );
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>
            {emailMode ? "Email viewing plan" : "Message viewing plan"}
          </Text>
          <Text style={styles.hint}>
            {emailMode
              ? "Choose a lead with an email address. This sends through HouzzatPRO."
              : "Choose a lead with in-system chat. Phone-only prospects stay on the device message apps."}
          </Text>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search leads"
            placeholderTextColor="#94A3B8"
            style={styles.search}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {leadsLoading ? (
            <View style={styles.loader}>
              <ActivityIndicator color="#0F766E" />
            </View>
          ) : (
            <ScrollView style={styles.list}>
              {leads.map((lead) => {
                const selected = lead.id === selectedLeadId;
                return (
                  <TouchableOpacity
                    key={lead.id}
                    style={[styles.row, selected && styles.rowActive]}
                    onPress={() => setSelectedLeadId(lead.id)}
                  >
                    <Text style={styles.name}>{leadDisplayName(lead)}</Text>
                    <Text style={styles.meta}>
                      {lead.customer?.email?.trim() ||
                        formatPhoneDisplay(lead.customer?.phone) ||
                        "No email"}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
          <TouchableOpacity
            style={[styles.send, (!selectedLeadId || sending) && styles.sendDisabled]}
            disabled={!selectedLeadId || sending}
            onPress={() => void send()}
          >
            <Text style={styles.sendText}>{sending ? "Sending…" : "Send"}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onClose}>
            <Text style={styles.cancel}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15, 23, 42, 0.45)",
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 16,
    maxHeight: "80%",
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: "#1E2A38",
  },
  hint: {
    marginTop: 6,
    color: "#64748B",
    fontSize: 13,
  },
  search: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#D8DEE6",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#1E2A38",
  },
  error: {
    marginTop: 8,
    color: "#B91C1C",
  },
  loader: {
    paddingVertical: 24,
    alignItems: "center",
  },
  list: {
    maxHeight: 280,
    marginTop: 8,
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
  },
  cancel: {
    marginTop: 12,
    textAlign: "center",
    color: "#64748B",
    fontWeight: "600",
  },
});
