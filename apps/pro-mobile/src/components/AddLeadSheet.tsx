import React, { useState } from "react";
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

const ATTESTATION =
  "I confirm I have documented the applicable permission or lawful basis to contact this lead.";

const SOURCES = [
  "Manual Entry",
  "Referral",
  "Door Knocking",
  "Open House",
  "Cold Calling",
  "Social Media",
  "Personal Contact",
  "Other",
] as const;

type LeadKind = "buyer" | "seller" | "both";

export function AddLeadSheet({
  visible,
  onClose,
  onCreated,
}: {
  visible: boolean;
  onClose: () => void;
  onCreated: (leadId: string) => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [kind, setKind] = useState<LeadKind>("buyer");
  const [source, setSource] = useState<(typeof SOURCES)[number]>("Manual Entry");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existingLeadId, setExistingLeadId] = useState<string | null>(null);

  const reset = () => {
    setError(null);
    setExistingLeadId(null);
  };

  const submit = async () => {
    if (pending) return;
    setError(null);
    setExistingLeadId(null);
    if (!name.trim() || !email.trim()) {
      setError("Name and email are required.");
      return;
    }
    if (!confirmed) {
      setError("Confirm permission to contact this lead.");
      return;
    }
    setPending(true);
    const noteLines = [
      notes.trim(),
      address.trim() ? `Address: ${address.trim()}` : "",
    ].filter(Boolean);
    try {
      const res = await mobileApiClient.post<{
        ok: boolean;
        leadId?: string;
        message?: string;
        matches?: { leadId?: string }[];
      }>("/leads", {
        name: name.trim(),
        email: email.trim(),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        sendWelcomeEmail: false,
        manualSource: source,
        ...(noteLines.length ? { notes: noteLines.join("\n") } : {}),
        profiles: {
          buyer: kind === "buyer" || kind === "both",
          seller: kind === "seller" || kind === "both",
        },
        ...(kind !== "buyer" && address.trim()
          ? { sellerProperty: { address: address.trim() } }
          : {}),
        attestation: { confirmed: true, statement: ATTESTATION },
      });
      if (!res.ok) {
        const details = res.details as
          | { matches?: { leadId?: string }[] }
          | undefined;
        const matchId = details?.matches?.find((match) => match.leadId)?.leadId;
        if (matchId) setExistingLeadId(matchId);
        setError(res.message || "Could not create the lead.");
        return;
      }
      const leadId = (res.data as { leadId?: string } | undefined)?.leadId;
      if (!leadId) {
        setError("The server did not return the new lead.");
        return;
      }
      Alert.alert("Lead created", "The lead is unverified and was not added to marketing email.");
      onCreated(leadId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <Text style={styles.title}>Add lead</Text>
          <TouchableOpacity onPress={onClose} disabled={pending}>
            <Text style={styles.close}>Close</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.form}>
          <Field label="Full name" value={name} onChangeText={(value) => { reset(); setName(value); }} />
          <Field label="Email" value={email} onChangeText={(value) => { reset(); setEmail(value); }} keyboardType="email-address" />
          <Field label="Cell number" value={phone} onChangeText={(value) => { reset(); setPhone(value); }} keyboardType="phone-pad" />
          <Text style={styles.label}>Lead type</Text>
          <View style={styles.row}>
            {(["buyer", "seller", "both"] as const).map((item) => (
              <TouchableOpacity
                key={item}
                style={[styles.chip, kind === item && styles.chipOn]}
                onPress={() => setKind(item)}
              >
                <Text style={[styles.chipText, kind === item && styles.chipTextOn]}>
                  {item === "both" ? "Both" : item === "buyer" ? "Buyer" : "Seller"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.label}>Source</Text>
          <View style={styles.row}>
            {SOURCES.map((item) => (
              <TouchableOpacity
                key={item}
                style={[styles.chip, source === item && styles.chipOn]}
                onPress={() => setSource(item)}
              >
                <Text style={[styles.chipText, source === item && styles.chipTextOn]}>{item}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Field label="Address (optional)" value={address} onChangeText={setAddress} />
          <Field label="Notes (optional)" value={notes} onChangeText={setNotes} multiline />
          <TouchableOpacity style={styles.checkRow} onPress={() => setConfirmed((value) => !value)}>
            <View style={[styles.box, confirmed && styles.boxOn]} />
            <Text style={styles.checkText}>{ATTESTATION}</Text>
          </TouchableOpacity>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {existingLeadId ? (
            <TouchableOpacity
              style={styles.secondary}
              onPress={() => onCreated(existingLeadId)}
            >
              <Text style={styles.secondaryText}>Open existing lead</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.primary} disabled={pending} onPress={() => void submit()}>
            {pending ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryText}>Create lead</Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </View>
    </Modal>
  );
}

function Field({
  label,
  value,
  onChangeText,
  keyboardType,
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  keyboardType?: "email-address" | "phone-pad";
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.inputMulti]}
        value={value}
        onChangeText={onChangeText}
        autoCapitalize={keyboardType ? "none" : "words"}
        keyboardType={keyboardType}
        multiline={multiline}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F8FAFC" },
  header: {
    paddingTop: 18,
    paddingHorizontal: 16,
    paddingBottom: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: { fontSize: 18, fontWeight: "700", color: "#0F172A" },
  close: { color: "#475569", fontSize: 15 },
  form: { padding: 16, paddingBottom: 40 },
  field: { marginBottom: 12 },
  label: { fontSize: 12, fontWeight: "600", color: "#334155", marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: "#0F172A",
  },
  inputMulti: { minHeight: 72, textAlignVertical: "top" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  chip: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#FFFFFF",
  },
  chipOn: { backgroundColor: "#0F172A", borderColor: "#0F172A" },
  chipText: { fontSize: 12, color: "#334155" },
  chipTextOn: { color: "#FFFFFF" },
  checkRow: { flexDirection: "row", gap: 8, alignItems: "flex-start", marginVertical: 8 },
  box: { width: 18, height: 18, borderWidth: 1, borderColor: "#94A3B8", borderRadius: 4, marginTop: 2 },
  boxOn: { backgroundColor: "#0F766E", borderColor: "#0F766E" },
  checkText: { flex: 1, fontSize: 12, color: "#334155" },
  error: { color: "#BC3541", marginBottom: 8 },
  primary: {
    marginTop: 8,
    backgroundColor: "#0F766E",
    borderRadius: 10,
    alignItems: "center",
    paddingVertical: 12,
  },
  primaryText: { color: "#FFFFFF", fontWeight: "700" },
  secondary: {
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#334155",
    borderRadius: 10,
    alignItems: "center",
    paddingVertical: 10,
  },
  secondaryText: { color: "#0F172A", fontWeight: "600" },
});
