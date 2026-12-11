/**
 * Small line marks for the lead chat composer. Drawn with Views so they
 * stay centered and do not depend on an icon font.
 */

import React from "react";
import { View } from "react-native";

const INK = "#5B7A6C";

export function ChatSearchMark({ color = "#64748B" }: { color?: string }) {
  return (
    <View style={{ width: 18, height: 18 }}>
      <View
        style={{
          width: 12,
          height: 12,
          borderRadius: 6,
          borderWidth: 1.6,
          borderColor: color,
        }}
      />
      <View
        style={{
          position: "absolute",
          width: 6,
          height: 1.6,
          borderRadius: 1,
          backgroundColor: color,
          right: 0,
          bottom: 2,
          transform: [{ rotate: "45deg" }],
        }}
      />
    </View>
  );
}

export function ChatEmojiMark({ color = INK }: { color?: string }) {
  return (
    <View
      style={{
        width: 20,
        height: 20,
        borderRadius: 10,
        borderWidth: 1.5,
        borderColor: color,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View style={{ flexDirection: "row", gap: 4, marginTop: 1 }}>
        <View style={{ width: 2, height: 2, borderRadius: 1, backgroundColor: color }} />
        <View style={{ width: 2, height: 2, borderRadius: 1, backgroundColor: color }} />
      </View>
      <View
        style={{
          width: 8,
          height: 4,
          marginTop: 2,
          borderBottomWidth: 1.5,
          borderBottomColor: color,
          borderBottomLeftRadius: 6,
          borderBottomRightRadius: 6,
        }}
      />
    </View>
  );
}

export function ChatBookmarkMark({ color = INK }: { color?: string }) {
  return (
    <View style={{ width: 14, height: 18, alignItems: "center" }}>
      <View
        style={{
          width: 12,
          height: 16,
          borderWidth: 1.5,
          borderColor: color,
          borderRadius: 2,
        }}
      />
      <View
        style={{
          position: "absolute",
          bottom: 1,
          width: 0,
          height: 0,
          borderLeftWidth: 5,
          borderRightWidth: 5,
          borderTopWidth: 5,
          borderLeftColor: "transparent",
          borderRightColor: "transparent",
          borderTopColor: color,
        }}
      />
    </View>
  );
}

export function ChatHouseMark({ color = INK }: { color?: string }) {
  return (
    <View style={{ width: 18, height: 18, alignItems: "center" }}>
      <View
        style={{
          width: 0,
          height: 0,
          borderLeftWidth: 8,
          borderRightWidth: 8,
          borderBottomWidth: 7,
          borderLeftColor: "transparent",
          borderRightColor: "transparent",
          borderBottomColor: color,
        }}
      />
      <View
        style={{
          width: 12,
          height: 8,
          marginTop: -1,
          borderWidth: 1.5,
          borderTopWidth: 0,
          borderColor: color,
        }}
      />
    </View>
  );
}

export function ChatMicMark() {
  return (
    <View style={{ alignItems: "center" }}>
      <View
        style={{
          width: 8,
          height: 12,
          borderRadius: 4,
          borderWidth: 1.6,
          borderColor: "#FFFFFF",
        }}
      />
      <View
        style={{
          width: 14,
          height: 7,
          marginTop: -1,
          borderWidth: 1.6,
          borderTopWidth: 0,
          borderColor: "#FFFFFF",
          borderBottomLeftRadius: 8,
          borderBottomRightRadius: 8,
        }}
      />
      <View style={{ width: 1.6, height: 3, backgroundColor: "#FFFFFF" }} />
    </View>
  );
}

export function ChatSendMark() {
  return (
    <View style={{ width: 16, height: 16, alignItems: "center", justifyContent: "center", transform: [{ rotate: "45deg" }] }}>
      <View
        style={{
          width: 0,
          height: 0,
          borderLeftWidth: 6,
          borderRightWidth: 6,
          borderBottomWidth: 12,
          borderLeftColor: "transparent",
          borderRightColor: "transparent",
          borderBottomColor: "#FFFFFF",
        }}
      />
    </View>
  );
}
