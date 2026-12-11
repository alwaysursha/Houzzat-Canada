import React from "react";
import { StyleSheet, Text, useColorScheme, View } from "react-native";

const COLORS = {
  "OTP Verified": { foreground: "#28754D", background: "#E4F2E9" },
  "System Verified": { foreground: "#345F9C", background: "#E5EDF9" },
  "Agent Verified": { foreground: "#916B25", background: "#F5ECD9" },
  Verified: { foreground: "#536473", background: "#E9EDF1" },
  Unverified: { foreground: "#777D84", background: "#EDEEF0" },
  "Agent Unverified": { foreground: "#777D84", background: "#EDEEF0" },
  Invalid: { foreground: "#BC3541", background: "#FCE8E8" },
} as const;

export type VerificationTagLabel = keyof typeof COLORS;

export function VerificationTag({ label }: { label: string }) {
  const scheme = useColorScheme();
  const palette = COLORS[label as VerificationTagLabel] ?? COLORS.Unverified;
  const dark = scheme === "dark";
  return (
    <View
      style={[
        styles.tag,
        {
          backgroundColor: dark ? palette.foreground : palette.background,
        },
      ]}
    >
      <Text
        style={[
          styles.label,
          { color: dark ? "#F8FAFC" : palette.foreground },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignSelf: "flex-start",
  },
  label: {
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 0.1,
  },
});
