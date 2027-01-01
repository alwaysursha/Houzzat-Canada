#!/usr/bin/env bash
# Watch monitors on an always-on Mac (launchd).
# Keep marketing:run and intelligent-automation:run in this committed runner.
# The LaunchAgent installer must not rewrite this file, or a reinstall would
# drop marketing automation.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

LOG_DIR="$ROOT/logs"
mkdir -p "$LOG_DIR"
LOG_FILE="$LOG_DIR/monitors.log"
MARKETING_LOCK_DIR="${TMPDIR:-/tmp}/houzzat-marketing.lock"
MARKETING_LOCK_STALE_SEC=1200

if [[ -x "$HOME/.nvm/versions/node/v22.17.0/bin/node" ]]; then
  export PATH="$HOME/.nvm/versions/node/v22.17.0/bin:$PATH"
fi
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

release_marketing_lock() {
  rm -rf "$MARKETING_LOCK_DIR" 2>/dev/null || true
}

acquire_marketing_lock() {
  if mkdir "$MARKETING_LOCK_DIR" 2>/dev/null; then
    echo "$$" >"$MARKETING_LOCK_DIR/pid"
    return 0
  fi
  local age=0
  if [[ -d "$MARKETING_LOCK_DIR" ]]; then
    age=$(( $(date +%s) - $(stat -f %m "$MARKETING_LOCK_DIR" 2>/dev/null || echo 0) ))
  fi
  if [[ "$age" -ge "$MARKETING_LOCK_STALE_SEC" ]]; then
    echo "STALE: marketing lock older than ${MARKETING_LOCK_STALE_SEC}s; reclaiming"
    release_marketing_lock
    if mkdir "$MARKETING_LOCK_DIR" 2>/dev/null; then
      echo "$$" >"$MARKETING_LOCK_DIR/pid"
      return 0
    fi
  fi
  return 1
}

{
  echo "===== $(date -u '+%Y-%m-%dT%H:%M:%SZ') monitors start ====="
  pnpm monitors:run
  pnpm verify-email-nudge:run
  if acquire_marketing_lock; then
    trap release_marketing_lock EXIT
    pnpm marketing:run || true
    release_marketing_lock
    trap - EXIT
  else
    echo "SKIP: another marketing worker is already running"
  fi
  pnpm intelligent-automation:run || true
  echo "===== $(date -u '+%Y-%m-%dT%H:%M:%SZ') monitors done ====="
} >>"$LOG_FILE" 2>&1
