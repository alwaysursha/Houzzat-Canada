/**
 * Lightweight contact / action glyphs — no icon package dependency.
 * Drawn with Views so Android/iOS render identically (not emoji tofu).
 */

import React from "react";
import { StyleSheet, View } from "react-native";

const INK = "#64748B";

export function ContactPencilIcon({
  color = INK,
  size = 16,
}: {
  color?: string;
  size?: number;
}) {
  const thick = Math.max(2.4, size * 0.16);
  const body = size * 0.78;
  return (
    <View
      style={[styles.box, { width: size, height: size }]}
      accessibilityElementsHidden
    >
      <View
        style={{
          width: thick,
          height: body,
          alignItems: "center",
          transform: [{ rotate: "-42deg" }],
        }}
      >
        <View
          style={{
            width: thick,
            height: size * 0.14,
            backgroundColor: color,
            borderTopLeftRadius: thick,
            borderTopRightRadius: thick,
          }}
        />
        <View
          style={{
            width: thick * 0.72,
            height: 1,
            backgroundColor: "#FFFFFF",
          }}
        />
        <View
          style={{
            width: thick,
            height: size * 0.4,
            backgroundColor: color,
          }}
        />
        <View
          style={{
            width: 0,
            height: 0,
            borderLeftWidth: thick / 2,
            borderRightWidth: thick / 2,
            borderTopWidth: size * 0.2,
            borderLeftColor: "transparent",
            borderRightColor: "transparent",
            borderTopColor: color,
          }}
        />
      </View>
    </View>
  );
}

export function ContactBellIcon({
  color = INK,
  muted = false,
  size = 16,
}: {
  color?: string;
  muted?: boolean;
  size?: number;
}) {
  const tone = muted ? "#94A3B8" : color;
  const stroke = Math.max(1.6, size * 0.1);
  return (
    <View
      style={[styles.box, { width: size, height: size }, muted ? styles.muted : null]}
      accessibilityElementsHidden
    >
      <View
        style={{
          position: "absolute",
          top: size * 0.02,
          width: size * 0.16,
          height: size * 0.14,
          borderRadius: size,
          backgroundColor: tone,
        }}
      />
      <View
        style={{
          position: "absolute",
          top: size * 0.14,
          width: size * 0.62,
          height: size * 0.46,
          borderTopLeftRadius: size,
          borderTopRightRadius: size,
          borderWidth: stroke,
          borderBottomWidth: 0,
          borderColor: tone,
          backgroundColor: "transparent",
        }}
      />
      <View
        style={{
          position: "absolute",
          bottom: size * 0.16,
          width: size * 0.82,
          height: stroke,
          borderRadius: stroke,
          backgroundColor: tone,
        }}
      />
      <View
        style={{
          position: "absolute",
          bottom: size * 0.02,
          width: size * 0.22,
          height: size * 0.12,
          borderBottomLeftRadius: size,
          borderBottomRightRadius: size,
          backgroundColor: tone,
        }}
      />
    </View>
  );
}

/** Lucide Mail — envelope outline (Android often lacks ✉ glyph). */
export function ContactMailIcon({
  color = INK,
  size = 14,
}: {
  color?: string;
  size?: number;
}) {
  const w = size;
  const h = size * 0.75;
  return (
    <View
      style={[styles.box, { width: w, height: h }]}
      accessibilityElementsHidden
    >
      <View
        style={[
          styles.mailBox,
          {
            width: w,
            height: h,
            borderColor: color,
            borderRadius: Math.max(1.5, size * 0.1),
          },
        ]}
      />
      <View
        style={[
          styles.mailFlapLeft,
          {
            width: w * 0.55,
            height: 1.5,
            backgroundColor: color,
            top: h * 0.12,
            left: 1,
            transform: [{ rotate: "28deg" }],
          },
        ]}
      />
      <View
        style={[
          styles.mailFlapRight,
          {
            width: w * 0.55,
            height: 1.5,
            backgroundColor: color,
            top: h * 0.12,
            right: 1,
            transform: [{ rotate: "-28deg" }],
          },
        ]}
      />
    </View>
  );
}

export function ContactPhoneIcon({
  color = INK,
  size = 14,
}: {
  color?: string;
  size?: number;
}) {
  return (
    <View
      style={[styles.box, { width: size, height: size }]}
      accessibilityElementsHidden
    >
      <View
        style={[
          styles.phoneBody,
          {
            width: size * 0.55,
            height: size * 0.85,
            borderColor: color,
            borderRadius: size * 0.12,
          },
        ]}
      />
      <View
        style={[
          styles.phoneEar,
          {
            width: size * 0.22,
            height: size * 0.08,
            backgroundColor: color,
            top: size * 0.14,
          },
        ]}
      />
    </View>
  );
}

export function ContactChatIcon({
  color = "#FFFFFF",
  size = 16,
}: {
  color?: string;
  size?: number;
}) {
  return (
    <View
      style={[styles.box, { width: size, height: size }]}
      accessibilityElementsHidden
    >
      <View
        style={[
          styles.chatBubble,
          {
            width: size * 0.78,
            height: size * 0.58,
            borderColor: color,
            borderRadius: size * 0.18,
          },
        ]}
      />
      <View
        style={[
          styles.chatTail,
          {
            borderTopWidth: size * 0.22,
            borderRightWidth: size * 0.22,
            borderTopColor: color,
            bottom: size * 0.06,
            left: size * 0.18,
          },
        ]}
      />
    </View>
  );
}

export function ContactPinIcon({
  color = "#DC2626",
  size = 14,
}: {
  color?: string;
  size?: number;
}) {
  return (
    <View
      style={[styles.box, { width: size, height: size }]}
      accessibilityElementsHidden
    >
      <View
        style={[
          styles.pinHead,
          {
            width: size * 0.7,
            height: size * 0.7,
            borderRadius: size * 0.35,
            borderColor: color,
            borderWidth: Math.max(1.5, size * 0.1),
          },
        ]}
      />
      <View
        style={[
          styles.pinDot,
          {
            width: size * 0.22,
            height: size * 0.22,
            borderRadius: size * 0.11,
            backgroundColor: color,
            top: size * 0.24,
          },
        ]}
      />
      <View
        style={[
          styles.pinPoint,
          {
            borderLeftWidth: size * 0.18,
            borderRightWidth: size * 0.18,
            borderTopWidth: size * 0.28,
            borderTopColor: color,
            bottom: 0,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  muted: {
    opacity: 0.55,
  },
  bellDome: {
    width: 10,
    height: 8,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    backgroundColor: "transparent",
  },
  bellBase: {
    width: 12,
    height: 1.5,
    borderRadius: 1,
    marginTop: 0,
  },
  bellClapper: {
    width: 2,
    height: 2,
    borderRadius: 1,
    marginTop: 1,
  },
  mailBox: {
    borderWidth: 1.5,
    backgroundColor: "transparent",
  },
  mailFlapLeft: {
    position: "absolute",
  },
  mailFlapRight: {
    position: "absolute",
  },
  phoneBody: {
    borderWidth: 1.5,
    backgroundColor: "transparent",
  },
  phoneEar: {
    position: "absolute",
    borderRadius: 1,
  },
  chatBubble: {
    borderWidth: 1.75,
    backgroundColor: "transparent",
    marginBottom: 2,
  },
  chatTail: {
    position: "absolute",
    width: 0,
    height: 0,
    borderRightColor: "transparent",
  },
  pinHead: {
    backgroundColor: "transparent",
    position: "absolute",
    top: 0,
  },
  pinDot: {
    position: "absolute",
  },
  pinPoint: {
    position: "absolute",
    width: 0,
    height: 0,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
  },
});

/** Checkbox / due-tasks mark — Android often lacks ✓ glyph. */
export function LaunchpadTaskIcon({
  color = "#F59E0B",
  size = 16,
}: {
  color?: string;
  size?: number;
}) {
  const stroke = Math.max(1.5, size * 0.12);
  return (
    <View
      style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
      accessibilityElementsHidden
    >
      <View
        style={{
          width: size * 0.9,
          height: size * 0.9,
          borderWidth: stroke,
          borderColor: color,
          borderRadius: Math.max(2, size * 0.15),
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: size * 0.42,
            height: size * 0.22,
            borderLeftWidth: stroke,
            borderBottomWidth: stroke,
            borderColor: color,
            transform: [{ rotate: "-45deg" }, { translateY: -size * 0.04 }],
            marginTop: -size * 0.06,
          }}
        />
      </View>
    </View>
  );
}

/** Simple bar-chart mark — Android often lacks ⏱ glyph. */
export function LaunchpadStatsIcon({
  color = "#2B6CB0",
  size = 16,
}: {
  color?: string;
  size?: number;
}) {
  const barW = Math.max(2, size * 0.18);
  const gap = Math.max(1.5, size * 0.08);
  return (
    <View
      style={{
        width: size,
        height: size,
        flexDirection: "row",
        alignItems: "flex-end",
        justifyContent: "center",
        gap,
        paddingBottom: size * 0.05,
      }}
      accessibilityElementsHidden
    >
      <View
        style={{
          width: barW,
          height: size * 0.45,
          borderRadius: 1,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          width: barW,
          height: size * 0.72,
          borderRadius: 1,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          width: barW,
          height: size * 0.55,
          borderRadius: 1,
          backgroundColor: color,
        }}
      />
    </View>
  );
}
