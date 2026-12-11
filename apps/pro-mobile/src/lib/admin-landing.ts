/**
 * Owners, admins, and agents share one cold-start surface.
 * Command Centre opens only from the explicit More control.
 */

export const STARTUP_SURFACE = "agent-launchpad" as const;

export type StartupSurface = typeof STARTUP_SURFACE;

/** Hardware Back on Launchpad exits. It does not open Command Centre. */
export function launchpadBackOpensCommandCentre(): boolean {
  return false;
}
