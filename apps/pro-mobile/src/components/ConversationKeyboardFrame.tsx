/**
 * The Lead Profile conversation container.
 * The outer frame is what gets measured. Padding is applied only to the
 * inner content, so a later keyboard event cannot measure the already
 * lifted layout and clear the offset.
 */

import React, { useEffect, useRef, useState } from "react";
import { Dimensions, Keyboard, StyleSheet, View } from "react-native";
import { keyboardOverlapLift } from "../lib/keyboard-overlap";

type FrameHandle = {
  measureInWindow: (
    callback: (x: number, y: number, width: number, height: number) => void,
  ) => void;
};

export function ConversationKeyboardFrame({
  active,
  children,
  cover,
}: {
  active: boolean;
  children: React.ReactNode;
  /** Sibling of the padded column, such as a listing preview. */
  cover?: React.ReactNode;
}) {
  const frameRef = useRef<FrameHandle | null>(null);
  const [lift, setLift] = useState(0);

  useEffect(() => {
    if (!active) {
      setLift(0);
      return;
    }
    const apply = (event?: { endCoordinates?: { height?: number; screenY?: number } }) => {
      const frame = frameRef.current;
      const keyboardHeight = event?.endCoordinates?.height ?? 0;
      if (!frame || keyboardHeight <= 0) {
        setLift(0);
        return;
      }
      const screenY = event?.endCoordinates?.screenY;
      frame.measureInWindow((_x: number, y: number, _width: number, height: number) => {
        setLift(
          keyboardOverlapLift({
            frameBottom: y + height,
            keyboardHeight,
            keyboardTop: typeof screenY === "number" ? screenY : null,
            windowHeight: Dimensions.get("window").height,
            screenHeight: Dimensions.get("screen").height,
          }),
        );
      });
    };
    const show = Keyboard.addListener("keyboardDidShow", (event) => apply(event));
    const change = Keyboard.addListener("keyboardDidChangeFrame", (event) => apply(event));
    const hide = Keyboard.addListener("keyboardDidHide", () => setLift(0));
    return () => {
      show.remove();
      change.remove();
      hide.remove();
    };
  }, [active]);

  return (
    <View ref={frameRef as never} style={styles.frame}>
      <View style={[styles.column, lift > 0 ? { paddingBottom: lift } : null]}>{children}</View>
      {cover}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 40,
    backgroundColor: "#F8FAFC",
  },
  column: {
    flex: 1,
  },
});
