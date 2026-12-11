/**
 * Play in-app update decision. Production flavor only.
 * Flexible is the default. Immediate is only for Play priority 4 or higher,
 * and only when the agent is not in a call, composing, or an unsaved form.
 * Dev builds and installs that did not come from Play do not prompt.
 */

export type PlayUpdatePrompt = "none" | "flexible" | "immediate";

export function planPlayAppUpdate(input: {
  devFlavor: boolean;
  installedFromPlay: boolean;
  updateAvailable: boolean;
  priority: number;
  busy: boolean;
}): PlayUpdatePrompt {
  if (input.devFlavor || !input.installedFromPlay || !input.updateAvailable) {
    return "none";
  }
  if (input.busy) return "none";
  if (input.priority >= 4) return "immediate";
  return "flexible";
}

/** A phone call is in progress until the outcome flow returns to idle. */
export function dialerBlocksPlayUpdate(
  status: "idle" | "pending_return" | "open",
): boolean {
  switch (status) {
    case "idle":
      return false;
    case "pending_return":
    case "open":
      return true;
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

/** Unsent chat or email text, a send in flight, or a voice draft. */
export function messageComposerBlocksPlayUpdate(input: {
  draft: string;
  sending: boolean;
  recording?: boolean;
  pendingVoice?: boolean;
  replying?: boolean;
}): boolean {
  return (
    input.draft.trim().length > 0 ||
    input.sending ||
    input.recording === true ||
    input.pendingVoice === true ||
    input.replying === true
  );
}
