#!/usr/bin/env bash
# Installs the Android app on the running emulator and checks that it opens. Then, with a copy of it that plays hunts on
# this computer, plays the demo and opens a Sight: the emulator's camera, through the recognition model.
#   mobile/e2e/android.sh <path to the .apk> <path to the copy, built with EXPO_PUBLIC_SITE=http://localhost:3000>
set -euo pipefail
id=com.shortcentral.cluehunt
out=/tmp/android
mkdir -p $out
trap 'adb exec-out screencap -p > $out/last.png || true; adb logcat -d -t 800 > $out/log.txt || true; adb logcat -d | grep -E "ReactNativeJS|VisionCamera|CameraX|Camera2|CameraSession|CameraState|tflite|AndroidRuntime" | tail -300 > $out/camera.txt || true; grep -F "Camera: " $out/camera.txt | tail -5 || true' EXIT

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

npx tsx e2e/server.mts > $out/server.log 2>&1 &
server=$!
until grep -q ready $out/server.log; do kill -0 $server; sleep 1; done
adb reverse tcp:3000 tcp:3000
adb install -r "$2"
flows=$PWD/e2e
# Pictures are saved where it runs.
(cd $out && maestro test --debug-output $out/maestro-demo "$flows/demo.yaml")
(cd $out && maestro test --debug-output $out/maestro "$flows/look-join.yaml")
echo "The camera's frames reach the recognition model"
