import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useIsFocused } from "@react-navigation/native";

/** True only while this screen is the focused route and the app is active. */
export function useVisibleScreen(): boolean {
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState === "active");

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      setActive(next === "active");
    });
    return () => sub.remove();
  }, []);

  return focused && active;
}
