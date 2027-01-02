#!/usr/bin/env bash
# The app in an iPhone simulator, against the real server code. Needs a Mac with Xcode and Maestro.
#   mobile/e2e/run.sh boot                                       starts the simulator, which then needs a while to calm down
#   mobile/e2e/run.sh <path to Cluehunt.app> <part> [<part>...]  each part from a clean start, and again if it fails
# The app is built for the simulator with EXPO_PUBLIC_SITE=http://localhost:3000. The parts are in ios-part.sh.
set -euo pipefail
cd "$(dirname "$0")"
. ./lib.sh
phone=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; print(next(d["udid"] for r in json.load(sys.stdin)["devices"].values() for d in r if d["name"] == "iPhone 17"))')
export phone
if [ "$1" = boot ]; then xcrun simctl boot "$phone"; exit; fi
app=$1; shift
export out=${E2E_OUT:-/tmp/cluehunt-e2e}
mkdir -p "$out"
xcrun simctl boot "$phone" 2> /dev/null || true # unless it's on already
trap 'xcrun simctl shutdown $phone || true' EXIT
bash ios-part.sh "$app" settle 1

# One that fails doesn't stop the others from being tried.
failed=
for part in "$@"; do twice "iPhone, $part" ios-part.sh "$app" "$part" || failed="$failed $part"; done
[ -z "$failed" ] || { echo "Failed:$failed"; exit 1; }
