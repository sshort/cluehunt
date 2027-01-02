#!/usr/bin/env bash
# The Android app on the running emulator.
#   mobile/e2e/android.sh opens <path to the .apk>             the real app installs and opens
#   mobile/e2e/android.sh <path to the copy> <flow> [<flow>...]  a copy built with EXPO_PUBLIC_SITE=http://localhost:3000 plays
#                                                              hunts on this computer, each flow again if it fails
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
id=com.shortcentral.cluehunt
export out=${E2E_OUT:-/tmp/android}
mkdir -p "$out"

if [ "$1" = opens ]; then
  trap 'adb exec-out screencap -p > $out/home.png || true; adb logcat -d -t 800 > $out/log.txt || true' EXIT
  adb install "$2"
  adb shell am start -W -n $id/.MainActivity
  for _ in $(seq 30); do
    adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 && adb shell cat /sdcard/ui.xml > "$out/ui.xml" || true
    grep -q "Join a hunt" "$out/ui.xml" && shown=1 && break
    sleep 2
  done
  [ -n "${shown:-}" ] || { echo "Never showed: Join a hunt"; exit 1; }
  adb shell pidof $id > /dev/null || { echo "The app closed by itself"; exit 1; }
  echo "The Android app opens"
  exit
fi

adb install -r "$1"; shift
failed=
for flow in "$@"; do twice "Android, $flow" android-part.sh "$flow" || failed="$failed $flow"; done
[ -z "$failed" ] || { echo "Failed:$failed"; exit 1; }
