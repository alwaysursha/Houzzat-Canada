/**
 * Lists website actions that share one existing page.
 * The button opens that page. It does not claim a hidden dialog opened.
 */

import React from "react";
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

export type WebWorkflowChoice = {
  id: string;
  label: string;
  detail: string;
};

type WebWorkflowSheetProps = {
  visible: boolean;
  title: string;
  choices: WebWorkflowChoice[];
  onClose: () => void;
  onChoose: (id: string) => void;
};

export function WebWorkflowSheet({
  visible,
  title,
  choices,
  onClose,
  onChoose,
}: WebWorkflowSheetProps) {
  if (!visible) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>{title}</Text>
          {choices.map((choice) => (
            <TouchableOpacity
              key={choice.id}
              style={styles.row}
              onPress={() => onChoose(choice.id)}
            >
              <Text style={styles.label}>{choice.label}</Text>
              <Text style={styles.detail}>{choice.detail}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity onPress={onClose} style={styles.cancel}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
  },
  title: { color: "#1E2A38", fontSize: 17, fontWeight: "700", marginBottom: 8 },
  row: {
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  label: { color: "#0F6B4C", fontSize: 15, fontWeight: "700" },
  detail: { color: "#64748B", fontSize: 12, lineHeight: 17, marginTop: 3 },
  cancel: { marginTop: 8, alignSelf: "flex-start", paddingVertical: 8 },
  cancelText: { color: "#1E2A38", fontSize: 15, fontWeight: "600" },
});
