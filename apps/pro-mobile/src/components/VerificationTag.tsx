import React, { useEffect, useState } from "react";
import {
  Appearance,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  verificationIndicator,
  type VerificationAction,
  type VerificationChannel,
} from "../lib/crm-native";

const TAG_COLORS: Record<string, { foreground: string; background: string }> = {
  "OTP Verified": { foreground: "#28754D", background: "#E4F2E9" },
  "System Verified": { foreground: "#345F9C", background: "#E5EDF9" },
  "Agent Verified": { foreground: "#28754D", background: "#E4F2E9" },
  Verified: { foreground: "#28754D", background: "#E4F2E9" },
  Unverified: { foreground: "#777D84", background: "#EDEEF0" },
  "Agent Unverified": { foreground: "#777D84", background: "#EDEEF0" },
  Invalid: { foreground: "#BC3541", background: "#FCE8E8" },
};

const TAG_COLORS_DARK: Record<string, { foreground: string; background: string }> = {
  "OTP Verified": { foreground: "#B7E0C8", background: "#1B3D2C" },
  "System Verified": { foreground: "#C5D7F5", background: "#1C3358" },
  "Agent Verified": { foreground: "#B7E0C8", background: "#1B3D2C" },
  Verified: { foreground: "#B7E0C8", background: "#1B3D2C" },
  Unverified: { foreground: "#C8CDD2", background: "#2C3136" },
  "Agent Unverified": { foreground: "#C8CDD2", background: "#2C3136" },
  Invalid: { foreground: "#F5C2C6", background: "#4C2428" },
};

const INDICATOR = {
  check: { glyph: "✓", color: "#28754D" },
  warn: { glyph: "!", color: "#B45309" },
  cross: { glyph: "×", color: "#BC3541" },
} as const;

function useAppearanceScheme() {
  const [scheme, setScheme] = useState(Appearance.getColorScheme());
  useEffect(() => {
    const subscription = Appearance.addChangeListener(
      (preferences: { colorScheme: "light" | "dark" | null | undefined }) => {
        setScheme(preferences.colorScheme);
      },
    );
    return () => subscription.remove();
  }, []);
  return scheme;
}

export function VerificationTag({
  label,
  onPress,
}: {
  label: string | null | undefined;
  onPress: () => void;
}) {
  const scheme = useAppearanceScheme();
  if (!label) return null;
  const palette = scheme === "dark" ? TAG_COLORS_DARK : TAG_COLORS;
  const colors = palette[label] ?? palette.Unverified;
  return (
    <Pressable
      onPress={onPress}
      style={[styles.tag, { backgroundColor: colors.background }]}
      accessibilityRole="button"
      accessibilityLabel={`${label}. Change verification`}
    >
      <Text style={[styles.tagText, { color: colors.foreground }]}>{label}</Text>
    </Pressable>
  );
}

/** Compact dashboard control. The indicator is the control, not a second icon beside a tag. */
export function VerificationMark({
  label,
  onPress,
}: {
  label: string | null | undefined;
  onPress: () => void;
}) {
  const kind = verificationIndicator(label);
  if (!kind || !label) return null;
  const mark = INDICATOR[kind];
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={[styles.mark, { color: mark.color }]}>{mark.glyph}</Text>
    </Pressable>
  );
}

export function VerificationActionSheet({
  visible,
  channel,
  reason,
  saving,
  onChangeReason,
  onClose,
  onChoose,
}: {
  visible: boolean;
  channel: VerificationChannel | null;
  reason: string;
  saving: boolean;
  onChangeReason: (value: string) => void;
  onClose: () => void;
  onChoose: (action: VerificationAction) => void;
}) {
  const subject = channel === "phone" ? "cell number" : "email";
  return (
    <Modal visible={visible && channel != null} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetRoot}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <Text style={styles.title}>Verification</Text>
        <Text style={styles.subtitle}>
          This records an agent decision for the {subject}. It does not complete OTP sign-in
          or change the account lock.
        </Text>
        <TextInput
          value={reason}
          onChangeText={onChangeReason}
          placeholder="Invalid reason (optional)"
          placeholderTextColor="#94A3B8"
          style={styles.reason}
        />
        <Pressable style={styles.choice} disabled={saving} onPress={() => onChoose("verified")}>
          <Text style={styles.choiceText}>Verified</Text>
          <Text style={styles.choiceHint}>Shows Agent Verified</Text>
        </Pressable>
        <Pressable style={styles.choice} disabled={saving} onPress={() => onChoose("unverified")}>
          <Text style={styles.choiceText}>Unverified</Text>
          <Text style={styles.choiceHint}>Shows Agent Unverified</Text>
        </Pressable>
        <Pressable style={styles.choice} disabled={saving} onPress={() => onChoose("invalid")}>
          <Text style={[styles.choiceText, styles.invalidText]}>Invalid</Text>
          <Text style={styles.choiceHint}>
            Uses the reason above. An update request is sent only when one is not already pending.
          </Text>
        </Pressable>
        <Pressable onPress={onClose} disabled={saving}>
          <Text style={styles.cancel}>{saving ? "Saving…" : "Cancel"}</Text>
        </Pressable>
      </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  tag: {
    flexShrink: 0,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginLeft: 8,
  },
  tagText: { fontSize: 11, fontWeight: "700" },
  mark: { fontSize: 16, fontWeight: "800", marginLeft: 6 },
  sheetRoot: { ...StyleSheet.absoluteFillObject, justifyContent: "flex-end", zIndex: 40 },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(15, 23, 42, 0.45)" },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
  },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  subtitle: { fontSize: 13, color: "#475569", marginTop: 6, marginBottom: 12, lineHeight: 18 },
  choice: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  choiceText: { fontSize: 15, fontWeight: "700", color: "#0F172A" },
  choiceHint: { fontSize: 12, color: "#64748B", marginTop: 2 },
  invalidText: { color: "#BC3541" },
  reason: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#0F172A",
    marginTop: 4,
  },
  cancel: { textAlign: "center", color: "#64748B", fontWeight: "700", paddingVertical: 14 },
});
