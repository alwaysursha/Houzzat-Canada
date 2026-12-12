import React, { useEffect, useRef, useState } from "react";
import { sendWelcomeEmailField } from "../lib/add-lead-submit";
import { formatPhoneAsYouType } from "../lib/phone-display";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

export const LEAD_CONTACT_ATTESTATION =
  "I confirm I have documented the applicable permission or lawful basis to contact this lead.";

type Basis = "" | "express" | "implied";

export function AddLeadSheet({
  visible,
  saving,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  saving: boolean;
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => Promise<string | null>;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [attested, setAttested] = useState(false);
  const [sendWelcome, setSendWelcome] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const wasVisible = useRef(false);

  useEffect(() => {
    if (visible && !wasVisible.current) {
      setSendWelcome(false);
      setName("");
      setEmail("");
      setPhone("");
      setError(null);
      setEmailError(null);
      setPhoneError(null);
      setAttested(false);
    }
    wasVisible.current = visible;
  }, [visible]);
  const [buyer, setBuyer] = useState(true);
  const [seller, setSeller] = useState(false);
  const [city, setCity] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [beds, setBeds] = useState("");
  const [baths, setBaths] = useState("");
  const [buyerAlerts, setBuyerAlerts] = useState(false);
  const [address, setAddress] = useState("");
  const [weeklyReports, setWeeklyReports] = useState(false);
  const [basis, setBasis] = useState<Basis>("");
  const [method, setMethod] = useState<"verbal" | "written" | "electronic">("written");
  const [obtainedAt, setObtainedAt] = useState("");
  const [obtainedBy, setObtainedBy] = useState("");
  const [disclosures, setDisclosures] = useState(false);
  const [relationship, setRelationship] = useState("existing_business");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [buyerScope, setBuyerScope] = useState(false);
  const [sellerScope, setSellerScope] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);

  const price = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? Math.round(parsed) : undefined;
  };

  const save = () => {
    if (saving) return;
    setError(null);
    setEmailError(null);
    setPhoneError(null);
    if (!name.trim()) {
      setError("Enter a first name.");
      return;
    }
    if (!buyer && !seller) {
      setError("Select a buyer profile, a seller profile, or both.");
      return;
    }
    const emailValue = email.trim();
    const phoneValue = phone.trim();
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailValue);
    if (emailValue && !emailOk) {
      setEmailError("Enter a valid email address.");
      return;
    }
    if (phoneValue && phoneValue.replace(/\D/g, "").length < 10) {
      setPhoneError("Enter a valid phone number.");
      return;
    }
    if (!emailValue && !phoneValue) {
      setEmailError("Enter a valid email address or phone number.");
      setPhoneError("Enter a valid email address or phone number.");
      return;
    }
    if (!emailValue && (sendWelcome || buyerAlerts || weeklyReports)) {
      setEmailError("Add an email address before sending email.");
      return;
    }
    const scope = [
      buyerScope ? "buyer_digest" : null,
      sellerScope ? "seller_report" : null,
    ].filter((item): item is string => Boolean(item));
    void onSubmit({
      name: name.trim(),
      email: emailValue || undefined,
      phone: phoneValue || undefined,
      attestation: attested
        ? { confirmed: true, statement: LEAD_CONTACT_ATTESTATION }
        : undefined,
      profiles: { buyer, seller },
      buyerSearch: buyer
        ? {
            cities: city.trim() ? [city.trim()] : undefined,
            minPrice: price(minPrice),
            maxPrice: price(maxPrice),
            minBeds: price(beds),
            minBaths: price(baths),
            alerts: buyerAlerts,
          }
        : undefined,
      sellerProperty:
        seller && address.trim()
          ? { address: address.trim(), weeklyReports }
          : undefined,
      ...sendWelcomeEmailField(sendWelcome),
      consent: basis
        ? {
            basis,
            obtainedAt: obtainedAt.trim() || undefined,
            scope,
            authorizedChannels: scope.length ? ["email"] : [],
            ...(basis === "express"
              ? {
                  method,
                  expressObtainedBy: obtainedBy.trim() || undefined,
                  disclosuresConfirmed: disclosures,
                }
              : {
                  impliedRelationship: relationship,
                  effectiveFrom: effectiveFrom.trim() || undefined,
                  expiresAt: expiresAt.trim() || undefined,
                }),
          }
        : undefined,
    }).then((message) => {
      if (message) setError(message);
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.title}>Add Lead</Text>
            <Text style={styles.hint}>Enter an email, a phone number, or both.</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Name" placeholderTextColor="#94A3B8" />
            <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="Email — optional with a phone number" placeholderTextColor="#94A3B8" autoCapitalize="none" keyboardType="email-address" />
            {emailError ? <Text style={styles.error}>{emailError}</Text> : null}
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={(next) => setPhone(formatPhoneAsYouType(next))}
              placeholder="(123) 456 - 7890 — optional with an email"
              placeholderTextColor="#94A3B8"
              keyboardType="phone-pad"
            />
            {phoneError ? <Text style={styles.error}>{phoneError}</Text> : null}
            <Pressable style={styles.checkRow} onPress={() => setAttested((value) => !value)}>
              <View style={[styles.box, attested && styles.boxOn]}>
                {attested ? <Text style={styles.mark}>✓</Text> : null}
              </View>
              <Text style={styles.checkText}>{LEAD_CONTACT_ATTESTATION}</Text>
            </Pressable>
            <Pressable style={styles.checkRow} onPress={() => setSendWelcome((value) => !value)}>
              <View style={[styles.box, sendWelcome && styles.boxOn]}>
                {sendWelcome ? <Text style={styles.mark}>✓</Text> : null}
              </View>
              <Text style={styles.checkText}>Send Welcome Email to this lead</Text>
            </Pressable>
            <Pressable onPress={() => setAdvanced((value) => !value)}>
              <Text style={styles.advanced}>{advanced ? "Hide Advanced Settings" : "Advanced Settings"}</Text>
            </Pressable>
            {advanced ? (
              <View>
                <View style={styles.row}>
                  <Pressable style={styles.checkRow} onPress={() => setBuyer((value) => !value)}>
                    <View style={[styles.box, buyer && styles.boxOn]}>{buyer ? <Text style={styles.mark}>✓</Text> : null}</View>
                    <Text style={styles.checkText}>Buyer</Text>
                  </Pressable>
                  <Pressable style={styles.checkRow} onPress={() => setSeller((value) => !value)}>
                    <View style={[styles.box, seller && styles.boxOn]}>{seller ? <Text style={styles.mark}>✓</Text> : null}</View>
                    <Text style={styles.checkText}>Seller</Text>
                  </Pressable>
                </View>
                {buyer ? (
                  <View>
                    <TextInput style={styles.input} value={city} onChangeText={setCity} placeholder="City" placeholderTextColor="#94A3B8" />
                    <TextInput style={styles.input} value={minPrice} onChangeText={setMinPrice} placeholder="Min price" placeholderTextColor="#94A3B8" keyboardType="numeric" />
                    <TextInput style={styles.input} value={maxPrice} onChangeText={setMaxPrice} placeholder="Max price" placeholderTextColor="#94A3B8" keyboardType="numeric" />
                    <TextInput style={styles.input} value={beds} onChangeText={setBeds} placeholder="Min beds" placeholderTextColor="#94A3B8" keyboardType="numeric" />
                    <TextInput style={styles.input} value={baths} onChangeText={setBaths} placeholder="Min baths" placeholderTextColor="#94A3B8" keyboardType="numeric" />
                    <Pressable style={styles.checkRow} onPress={() => setBuyerAlerts((value) => !value)}>
                      <View style={[styles.box, buyerAlerts && styles.boxOn]}>{buyerAlerts ? <Text style={styles.mark}>✓</Text> : null}</View>
                      <Text style={styles.checkText}>Email property alerts</Text>
                    </Pressable>
                  </View>
                ) : null}
                {seller ? (
                  <View>
                    <TextInput style={styles.input} value={address} onChangeText={setAddress} placeholder="Property address" placeholderTextColor="#94A3B8" />
                    <Pressable style={styles.checkRow} onPress={() => setWeeklyReports((value) => !value)}>
                      <View style={[styles.box, weeklyReports && styles.boxOn]}>{weeklyReports ? <Text style={styles.mark}>✓</Text> : null}</View>
                      <Text style={styles.checkText}>Weekly neighbourhood report</Text>
                    </Pressable>
                  </View>
                ) : null}
                <Text style={styles.label}>Customer consent for those emails</Text>
                <View style={styles.row}>
                  {(["", "express", "implied"] as const).map((item) => (
                    <Pressable key={item || "none"} onPress={() => setBasis(item)}>
                      <Text style={[styles.chip, basis === item && styles.chipOn]}>
                        {item === "" ? "Not documented" : item === "express" ? "Express" : "Implied"}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {basis === "express" ? (
                  <View>
                    <View style={styles.row}>
                      {(["verbal", "written", "electronic"] as const).map((item) => (
                        <Pressable key={item} onPress={() => setMethod(item)}>
                          <Text style={[styles.chip, method === item && styles.chipOn]}>{item}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <TextInput style={styles.input} value={obtainedBy} onChangeText={setObtainedBy} placeholder="Obtained by" placeholderTextColor="#94A3B8" />
                    <TextInput style={styles.input} value={obtainedAt} onChangeText={setObtainedAt} placeholder="Obtained on YYYY-MM-DD" placeholderTextColor="#94A3B8" />
                    <Pressable style={styles.checkRow} onPress={() => setDisclosures((value) => !value)}>
                      <View style={[styles.box, disclosures && styles.boxOn]}>{disclosures ? <Text style={styles.mark}>✓</Text> : null}</View>
                      <Text style={styles.checkText}>Required disclosures were confirmed</Text>
                    </Pressable>
                  </View>
                ) : null}
                {basis === "implied" ? (
                  <View>
                    <View style={styles.row}>
                      {(
                        [
                          ["existing_business", "Business"],
                          ["existing_non_business", "Non-business"],
                          ["inquiry", "Inquiry"],
                          ["business_card", "Card"],
                        ] as const
                      ).map(([value, label]) => (
                        <Pressable key={value} onPress={() => setRelationship(value)}>
                          <Text style={[styles.chip, relationship === value && styles.chipOn]}>{label}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <TextInput style={styles.input} value={effectiveFrom} onChangeText={setEffectiveFrom} placeholder="Effective from YYYY-MM-DD" placeholderTextColor="#94A3B8" />
                    <TextInput style={styles.input} value={expiresAt} onChangeText={setExpiresAt} placeholder="Expires YYYY-MM-DD" placeholderTextColor="#94A3B8" />
                  </View>
                ) : null}
                {basis ? (
                  <View>
                    <Pressable style={styles.checkRow} onPress={() => setBuyerScope((value) => !value)}>
                      <View style={[styles.box, buyerScope && styles.boxOn]}>{buyerScope ? <Text style={styles.mark}>✓</Text> : null}</View>
                      <Text style={styles.checkText}>Covers buyer property alerts</Text>
                    </Pressable>
                    <Pressable style={styles.checkRow} onPress={() => setSellerScope((value) => !value)}>
                      <View style={[styles.box, sellerScope && styles.boxOn]}>{sellerScope ? <Text style={styles.mark}>✓</Text> : null}</View>
                      <Text style={styles.checkText}>Covers seller neighbourhood reports</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <TouchableOpacity
              style={[styles.save, (!attested || saving) && styles.saveOff]}
              disabled={!attested || saving}
              onPress={save}
            >
              <Text style={styles.saveText}>{saving ? "Saving…" : "Create lead"}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.cancel}>Cancel</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(15, 23, 42, 0.45)" },
  sheet: {
    maxHeight: "92%",
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
  },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A", marginBottom: 12 },
  input: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
    color: "#0F172A",
    marginBottom: 8,
  },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, minHeight: 44, marginBottom: 8 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: "#94A3B8",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  boxOn: { backgroundColor: "#0F6B4C", borderColor: "#0F6B4C" },
  mark: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  checkText: { flex: 1, fontSize: 14, color: "#1E293B", lineHeight: 20 },
  advanced: { color: "#0F6B4C", fontWeight: "700", fontSize: 14, marginVertical: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  label: { fontSize: 13, fontWeight: "700", color: "#334155", marginTop: 8, marginBottom: 6 },
  chip: {
    borderWidth: 1,
    borderColor: "#D5E4DC",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: "#334155",
    overflow: "hidden",
  },
  chipOn: { backgroundColor: "#0F6B4C", color: "#FFFFFF", borderColor: "#0F6B4C" },
  hint: { color: "#64748B", fontSize: 13, marginBottom: 8, lineHeight: 18 },
  error: { color: "#E11D48", fontSize: 13, marginVertical: 6 },
  save: {
    backgroundColor: "#0F6B4C",
    borderRadius: 10,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  saveOff: { opacity: 0.45 },
  saveText: { color: "#FFFFFF", fontWeight: "800" },
  cancel: { textAlign: "center", color: "#64748B", fontWeight: "700", paddingVertical: 12 },
});
