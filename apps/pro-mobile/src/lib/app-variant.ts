import { NativeModules } from "react-native";
import { applyNativeVariant } from "./variant-flags";

type AppVariantNative = {
  devFlavor?: boolean;
  perfLogs?: boolean;
  appName?: string;
  stagingWebOrigin?: string;
  consumeLegacyWebSessionReset?: () => Promise<boolean>;
};

function variant(): AppVariantNative | undefined {
  return NativeModules.HouzzatProVariant as AppVariantNative | undefined;
}

/** Copy native flavor facts into the shared bundle before the first log. */
export function installNativeVariant(): void {
  const native = variant();
  const name = native?.appName;
  applyNativeVariant({
    devFlavor: native?.devFlavor === true,
    perfLogs: typeof native?.perfLogs === "boolean" ? native.perfLogs : true,
    appName: typeof name === "string" ? name : "HouzzatPRO",
    stagingWebOrigin:
      typeof native?.stagingWebOrigin === "string" ? native.stagingWebOrigin : "",
  });
}

/**
 * Drops a previous Capacitor WebView cookie session once.
 * Does not read cookies, passwords, or tokens, and does not touch other app files.
 */
export async function resetLegacyWebViewJarOnce(): Promise<void> {
  const native = variant();
  if (!native?.consumeLegacyWebSessionReset) return;
  try {
    await native.consumeLegacyWebSessionReset();
  } catch {
    // Flag is set only after a successful clear, so the next launch retries.
  }
}
