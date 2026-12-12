import { NativeModules, Platform } from "react-native";
import {
  planPlayAppUpdate,
  type PlayUpdatePrompt,
} from "./play-app-update-policy";

type PlayFacts = {
  devFlavor?: boolean;
  installedFromPlay?: boolean;
  updateAvailable?: boolean;
  priority?: number;
};

type PlayNative = {
  inspect: () => Promise<PlayFacts>;
  start: (mode: "flexible" | "immediate") => Promise<string>;
  setBusy: (busy: boolean) => void;
};

const reasons = new Set<string>();
const idleListeners = new Set<() => void>();
let prompting = false;

function nativePlay(): PlayNative | null {
  const native = NativeModules.HouzzatProPlayUpdate as PlayNative | undefined;
  if (!native?.inspect || !native.start) return null;
  return native;
}

export function playUpdateIsBusy(): boolean {
  return reasons.size > 0;
}

export function setPlayUpdateBusy(reason: string, busy: boolean): void {
  if (busy) reasons.add(reason);
  else reasons.delete(reason);
  nativePlay()?.setBusy(reasons.size > 0);
  if (reasons.size === 0) {
    for (const listener of idleListeners) listener();
  }
}

function onPlayUpdateIdle(listener: () => void): () => void {
  idleListeners.add(listener);
  return () => idleListeners.delete(listener);
}

export async function promptPlayAppUpdate(): Promise<PlayUpdatePrompt> {
  if (Platform.OS === "ios") return "none";
  const native = nativePlay();
  if (!native || prompting) return "none";
  prompting = true;
  try {
    const facts = await native.inspect();
    const decision = planPlayAppUpdate({
      devFlavor: facts.devFlavor === true,
      installedFromPlay: facts.installedFromPlay === true,
      updateAvailable: facts.updateAvailable === true,
      priority: typeof facts.priority === "number" ? facts.priority : 0,
      busy: playUpdateIsBusy(),
    });
    if (
      decision === "none" &&
      playUpdateIsBusy() &&
      facts.devFlavor !== true &&
      facts.installedFromPlay === true &&
      facts.updateAvailable === true
    ) {
      const stop = onPlayUpdateIdle(() => {
        stop();
        prompting = false;
        void promptPlayAppUpdate();
      });
      return "none";
    }
    if (decision === "none") return "none";
    await native.start(decision);
    return decision;
  } catch {
    return "none";
  } finally {
    if (!playUpdateIsBusy()) prompting = false;
  }
}
