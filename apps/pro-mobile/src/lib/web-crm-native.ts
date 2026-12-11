import { NativeModules } from "react-native";

/** Clears WebView cookies. Values are not read. */
export function clearIntegratedWebSession(): void {
  const native = NativeModules.HouzzatProWebSession;
  if (!native) return;
  void native.clear().catch(() => undefined);
}
