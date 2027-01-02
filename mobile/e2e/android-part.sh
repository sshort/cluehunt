#!/usr/bin/env bash
# One flow on the Android emulator, against a new server. Run by android.sh: android-part.sh <flow> <which try>
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
. "$root/mobile/e2e/lib.sh"
out="$out/$1-try$2"
mkdir -p "$out"
trap 'adb exec-out screencap -p > $out/last.png || true; adb logcat -d | grep -E "ReactNativeJS|VisionCamera|CameraX|Camera2|CameraSession|CameraState|tflite|AndroidRuntime" | tail -300 > $out/log.txt || true; stop_server' EXIT
adb logcat -c || true
start_server
adb reverse tcp:3000 tcp:3000
cd "$out" # pictures are saved where it runs
maestro test --debug-output "$out/maestro" "$root/mobile/e2e/$1.yaml"
