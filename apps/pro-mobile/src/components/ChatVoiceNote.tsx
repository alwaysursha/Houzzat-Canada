import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { formatVoiceDuration } from "../lib/chat-message-view";

const SPEEDS = [1, 1.5, 2] as const;

export function ChatVoiceNote({
  durationMs,
  positionMs,
  playing,
  paused,
  busy,
  tone,
  onToggle,
  onSeek,
  onSpeed,
}: {
  durationMs: number | null;
  positionMs: number;
  playing: boolean;
  paused: boolean;
  busy?: boolean;
  tone: "incoming" | "outgoing";
  onToggle: (speed: number) => void;
  onSeek?: (positionMs: number) => void;
  onSpeed?: (speed: number) => void;
}) {
  const [speedIndex, setSpeedIndex] = useState(0);
  const [trackWidth, setTrackWidth] = useState(1);
  const speed = SPEEDS[speedIndex] ?? 1;
  const known = durationMs && durationMs > 0 ? durationMs : 0;
  const shown = known > 0 ? Math.min(positionMs, known) : positionMs;
  const progress = known > 0 ? Math.min(100, Math.max(0, (shown / known) * 100)) : 0;
  const outgoing = tone === "outgoing";

  return (
    <View style={[styles.shell, outgoing ? styles.shellOut : styles.shellIn]}>
      <Pressable
        style={styles.play}
        onPress={() => onToggle(speed)}
        accessibilityRole="button"
        accessibilityLabel={playing && !paused ? "Pause voice note" : "Play voice note"}
      >
        {playing && !paused ? (
          <View style={styles.pause}>
            <View style={styles.pauseBar} />
            <View style={styles.pauseBar} />
          </View>
        ) : (
          <View style={styles.triangle} />
        )}
      </Pressable>
      <View style={styles.trackCol}>
        <Pressable
          style={[styles.track, outgoing ? styles.trackOut : styles.trackIn]}
          onLayout={(event: { nativeEvent: { layout: { width: number } } }) =>
            setTrackWidth(Math.max(1, event.nativeEvent.layout.width))
          }
          onPress={(event?: { nativeEvent: { locationX: number } }) => {
            if (!event || !onSeek || known <= 0) return;
            const ratio = Math.min(1, Math.max(0, event.nativeEvent.locationX / trackWidth));
            onSeek(Math.round(known * ratio));
          }}
          accessibilityRole="adjustable"
          accessibilityLabel="Seek voice note"
        >
          <View
            style={[styles.fill, outgoing ? styles.fillOut : styles.fillIn, { width: `${progress}%` }]}
          />
        </Pressable>
        <View style={styles.times}>
          <Text style={styles.time}>
            {busy ? "Loading…" : formatVoiceDuration(shown) ?? "0:00"}
          </Text>
          <Text style={styles.time}>{formatVoiceDuration(known) ?? "0:00"}</Text>
        </View>
      </View>
      <Pressable
        style={[styles.speed, outgoing ? styles.speedOut : styles.speedIn]}
        onPress={() => {
          const next = (speedIndex + 1) % SPEEDS.length;
          setSpeedIndex(next);
          onSpeed?.(SPEEDS[next] ?? 1);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Playback speed ${speed}×`}
      >
        <Text style={[styles.speedText, outgoing ? styles.speedTextOut : styles.speedTextIn]}>
          {speed}×
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    minWidth: 216,
    maxWidth: 280,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  shellOut: {
    backgroundColor: "rgba(15,107,76,0.12)",
  },
  shellIn: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D7E8DF",
  },
  play: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#0F6B4C",
    alignItems: "center",
    justifyContent: "center",
  },
  triangle: {
    width: 0,
    height: 0,
    marginLeft: 3,
    borderTopWidth: 7,
    borderBottomWidth: 7,
    borderLeftWidth: 11,
    borderTopColor: "transparent",
    borderBottomColor: "transparent",
    borderLeftColor: "#FFFFFF",
  },
  pause: {
    flexDirection: "row",
    gap: 3,
  },
  pauseBar: {
    width: 3,
    height: 12,
    borderRadius: 1,
    backgroundColor: "#FFFFFF",
  },
  trackCol: {
    flex: 1,
    gap: 4,
  },
  track: {
    height: 10,
    borderRadius: 999,
    overflow: "hidden",
    justifyContent: "center",
  },
  trackOut: {
    backgroundColor: "rgba(15,107,76,0.20)",
  },
  trackIn: {
    backgroundColor: "#D7E8DF",
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 999,
  },
  fillOut: {
    backgroundColor: "#0F6B4C",
  },
  fillIn: {
    backgroundColor: "#0F6B4C",
  },
  times: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  time: {
    fontSize: 11,
    fontWeight: "600",
    color: "rgba(26,46,36,0.75)",
    fontVariant: ["tabular-nums"],
  },
  speed: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  speedOut: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(15,107,76,0.25)",
  },
  speedIn: {
    backgroundColor: "#F4FAF7",
    borderWidth: 1,
    borderColor: "#D7E8DF",
  },
  speedText: {
    fontSize: 11,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  speedTextOut: {
    color: "#0F6B4C",
  },
  speedTextIn: {
    color: "#1A2E24",
  },
});
