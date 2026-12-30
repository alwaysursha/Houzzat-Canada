#!/usr/bin/env bash
# Install (or reinstall) the Houzzat monitors LaunchAgent on this Mac.
# Reinstalling must keep the committed runner, including marketing:run.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PLIST_SRC="$ROOT/scripts/macos/com.houzzat.monitors.plist"
PLIST_DST="$HOME/Library/LaunchAgents/com.houzzat.monitors.plist"
LABEL="com.houzzat.monitors"
RUN_SH="$ROOT/scripts/run-monitors-mac.sh"

if [[ ! -f "$RUN_SH" ]]; then
  echo "Missing runner: $RUN_SH" >&2
  exit 1
fi
if ! grep -q 'pnpm monitors:run' "$RUN_SH"; then
  echo "Runner is missing monitors:run; refusing to install." >&2
  exit 1
fi
if ! grep -q 'pnpm verify-email-nudge:run' "$RUN_SH"; then
  echo "Runner is missing verify-email-nudge:run; refusing to install." >&2
  exit 1
fi
if ! grep -q 'pnpm marketing:run' "$RUN_SH"; then
  echo "Runner is missing marketing:run; refusing to install." >&2
  exit 1
fi

chmod +x "$RUN_SH" "$ROOT/scripts/macos/install-monitors-launchagent.sh"
mkdir -p "$HOME/Library/LaunchAgents" "$ROOT/logs"

sed "s|__HOZZAT_ROOT__|$ROOT|g" "$PLIST_SRC" >"$PLIST_DST"

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl unload "$PLIST_DST" 2>/dev/null || true
if launchctl bootstrap "gui/$(id -u)" "$PLIST_DST" 2>/dev/null; then
  echo "Loaded via launchctl bootstrap: $LABEL"
else
  launchctl load "$PLIST_DST"
  echo "Loaded via launchctl load: $LABEL"
fi

echo
echo "Project:  $ROOT"
echo "Schedule: every 10 minutes"
echo "Jobs:     monitors, verify-email-nudge, marketing"
echo "Test now:"
echo "  launchctl kickstart -k gui/$(id -u)/$LABEL"
echo "Or:"
echo "  $RUN_SH"
echo "Logs:"
echo "  $ROOT/logs/monitors.log"
