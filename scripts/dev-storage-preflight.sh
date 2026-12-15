#!/bin/sh
# Refuse a local mobile build when the external APFS caches are not mounted.
# Does not attach a volume that is already mounted, and does not recreate
# a missing cache on the internal disk.
set -eu

t7="/Volumes/T7"
gradle="/Volumes/HouzzatGradle"
caches="/Volumes/HouzzatCaches"
image="$t7/HouzzatCaches.sparsebundle"
cursor_data="$t7/Cursor-Data/volume"

fail() {
  echo "dev-storage-preflight: $1" >&2
  exit 1
}

if [ ! -d "$t7" ]; then
  fail "T7 is not mounted. Refusing to write build caches to the internal disk."
fi

if [ ! -d "$gradle" ]; then
  fail "HouzzatGradle is not mounted."
fi

if [ ! -d "$caches" ]; then
  if [ ! -d "$image" ]; then
    fail "HouzzatCaches is not mounted and $image is missing."
  fi
  if mount | grep -F " on $caches " >/dev/null 2>&1; then
    fail "HouzzatCaches is listed as mounted but the directory is not usable."
  fi
  echo "dev-storage-preflight: attaching HouzzatCaches"
  hdiutil attach "$image" >/dev/null
fi

if ! mount | grep -F " on $caches " >/dev/null 2>&1; then
  fail "HouzzatCaches did not mount at $caches."
fi
if ! mount | grep -F " on $gradle " >/dev/null 2>&1; then
  fail "HouzzatGradle is not an attached volume."
fi
if [ ! -d "$cursor_data" ]; then
  fail "Cursor-Data volume is not mounted at $cursor_data."
fi

check_link() {
  link="$1"
  if [ ! -L "$link" ]; then
    fail "$link is not a symlink. Refusing to let this cache fall back to internal storage."
  fi
  if [ ! -d "$link" ]; then
    fail "$link does not resolve. The external volume is unavailable."
  fi
}

check_link "$HOME/Library/Caches/pnpm"
check_link "$HOME/Library/Caches/houzzat-ios-foundation"

echo "dev-storage-preflight: T7, HouzzatGradle, HouzzatCaches, and Cursor-Data are mounted."
