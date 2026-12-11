import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  PanResponder,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

const STAGE_W = 300;
const STAGE_H = 400;

type FocusCrop = {
  focusX: number;
  focusY: number;
  focusW: number;
};

type AccountPhotoEditorProps = {
  uri: string;
  naturalWidth: number;
  naturalHeight: number;
  uploading: boolean;
  progress: number;
  error: string | null;
  onCancel: () => void;
  onUse: (crop: FocusCrop) => void;
};

function imageBox(naturalWidth: number, naturalHeight: number) {
  const scale = Math.min(STAGE_W / naturalWidth, STAGE_H / naturalHeight);
  const drawnW = naturalWidth * scale;
  const drawnH = naturalHeight * scale;
  return {
    left: (STAGE_W - drawnW) / 2,
    top: (STAGE_H - drawnH) / 2,
    drawnW,
    drawnH,
  };
}

function clampCircle(
  box: { left: number; top: number; drawnW: number; drawnH: number },
  cx: number,
  cy: number,
  diameter: number,
) {
  const maxD = Math.min(box.drawnW, box.drawnH);
  const minD = Math.max(48, maxD * 0.28);
  const d = Math.min(maxD, Math.max(minD, diameter));
  const minX = box.left + d / 2;
  const maxX = box.left + box.drawnW - d / 2;
  const minY = box.top + d / 2;
  const maxY = box.top + box.drawnH - d / 2;
  return {
    d,
    cx: Math.min(maxX, Math.max(minX, cx)),
    cy: Math.min(maxY, Math.max(minY, cy)),
  };
}

export function AccountPhotoEditor({
  uri,
  naturalWidth,
  naturalHeight,
  uploading,
  progress,
  error,
  onCancel,
  onUse,
}: AccountPhotoEditorProps) {
  const box = useMemo(
    () => imageBox(naturalWidth, naturalHeight),
    [naturalHeight, naturalWidth],
  );
  const initial = clampCircle(
    box,
    box.left + box.drawnW / 2,
    box.top + box.drawnH / 2,
    Math.min(box.drawnW, box.drawnH) * 0.62,
  );
  const [circle, setCircle] = useState(initial);
  const drag = useRef(initial);
  const circleRef = useRef(initial);
  const uploadingRef = useRef(uploading);
  uploadingRef.current = uploading;
  circleRef.current = circle;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !uploadingRef.current,
        onMoveShouldSetPanResponder: () => !uploadingRef.current,
        onPanResponderGrant: () => {
          drag.current = circleRef.current;
        },
        onPanResponderMove: (_event, gesture) => {
          const next = clampCircle(
            box,
            drag.current.cx + gesture.dx,
            drag.current.cy + gesture.dy,
            drag.current.d,
          );
          circleRef.current = next;
          setCircle(next);
        },
      }),
    [box],
  );

  const resize = (delta: number) => {
    const next = clampCircle(box, circle.cx, circle.cy, circle.d + delta);
    circleRef.current = next;
    setCircle(next);
  };

  return (
    <View style={styles.backdrop}>
      <View style={styles.sheet}>
        <Text style={styles.title}>Adjust photo</Text>
        <Text style={styles.hint}>
          Drag the circle onto the face. That circle is the round photo beside your name.
        </Text>
        <View style={styles.stage}>
          <Image
            source={{ uri }}
            resizeMode="stretch"
            style={{
              position: "absolute",
              left: box.left,
              top: box.top,
              width: box.drawnW,
              height: box.drawnH,
            }}
          />
          <View
            {...pan.panHandlers}
            style={{
              position: "absolute",
              left: circle.cx - circle.d / 2,
              top: circle.cy - circle.d / 2,
              width: circle.d,
              height: circle.d,
              borderRadius: circle.d / 2,
              borderWidth: 3,
              borderColor: "#FFFFFF",
              backgroundColor: "rgba(255,255,255,0.08)",
            }}
          />
        </View>
        <View style={styles.zoomRow}>
          <TouchableOpacity style={styles.zoomBtn} disabled={uploading} onPress={() => resize(-18)}>
            <Text style={styles.zoomText}>−</Text>
          </TouchableOpacity>
          <Text style={styles.zoomLabel}>Circle size</Text>
          <TouchableOpacity style={styles.zoomBtn} disabled={uploading} onPress={() => resize(18)}>
            <Text style={styles.zoomText}>+</Text>
          </TouchableOpacity>
        </View>
        {uploading ? (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { flex: Math.max(progress, 0.02) }]} />
            <View style={{ flex: Math.max(1 - progress, 0) }} />
          </View>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <View style={styles.actions}>
          <TouchableOpacity style={styles.cancel} disabled={uploading} onPress={onCancel}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.use}
            disabled={uploading}
            onPress={() =>
              onUse({
                focusX: (circle.cx - box.left) / box.drawnW,
                focusY: (circle.cy - box.top) / box.drawnH,
                focusW: circle.d / box.drawnW,
              })
            }
          >
            {uploading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.useText}>Use photo</Text>
            )}
          </TouchableOpacity>
        </View>
        {uploading ? (
          <Text style={styles.progressLabel}>{Math.round(progress * 100)}%</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = {
  backdrop: {
    position: "absolute" as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 30,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center" as const,
    padding: 20,
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: "800" as const,
    color: "#152336",
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
    color: "#64748B",
  },
  stage: {
    width: STAGE_W,
    height: STAGE_H,
    alignSelf: "center" as const,
    overflow: "hidden" as const,
    borderRadius: 12,
    backgroundColor: "#0F172A",
  },
  zoomRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 16,
  },
  zoomBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#F1F5F9",
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  zoomText: {
    fontSize: 22,
    fontWeight: "700" as const,
    color: "#1E2A38",
  },
  zoomLabel: {
    fontSize: 13,
    fontWeight: "700" as const,
    color: "#64748B",
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "#E2E8F0",
    overflow: "hidden" as const,
    flexDirection: "row" as const,
  },
  progressFill: {
    height: 6,
    backgroundColor: "#0F766E",
  },
  progressLabel: {
    textAlign: "center" as const,
    fontSize: 12,
    fontWeight: "700" as const,
    color: "#0F766E",
  },
  error: {
    color: "#B91C1C",
    fontSize: 13,
  },
  actions: {
    flexDirection: "row" as const,
    gap: 10,
  },
  cancel: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#D8DEE6",
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingVertical: 12,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: "#1E2A38",
  },
  use: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: "#0F766E",
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingVertical: 12,
    minHeight: 44,
  },
  useText: {
    fontSize: 14,
    fontWeight: "700" as const,
    color: "#FFFFFF",
  },
};
