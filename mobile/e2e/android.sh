#!/usr/bin/env bash
# Installs the Android app on the running emulator and checks that it opens.
#   mobile/e2e/android.sh <path to the .apk>
set -euo pipefail
id=com.shortcentral.cluehunt
out=/tmp/android
mkdir -p $out
trap 'adb exec-out screencap -p > $out/last.png || true; adb logcat -d -t 800 > $out/log.txt || true' EXIT

shows() {
  for _ in $(seq 30); do
    adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 && adb shell cat /sdcard/ui.xml > $out/ui.xml || true
    grep -q "$1" $out/ui.xml && return 0
    sleep 2
  done
  echo "Never showed: $1"; return 1
}
adb install "$1"
adb shell am start -W -n $id/.MainActivity
shows "Join a hunt"
adb exec-out screencap -p > $out/home.png
adb shell pidof $id > /dev/null || { echo "The app closed by itself"; exit 1; }
echo "The Android app opens"
