#!/usr/bin/env bash
# The app in an iPhone simulator, against the real server code. Needs a Mac with Xcode and Maestro.
#   mobile/e2e/run.sh <path to Cluehunt.app, built for the simulator with EXPO_PUBLIC_SITE=http://localhost:3000>
# Shows that iOS asks for the camera and location once only: not after closing the app, restarting
# the phone or installing an update. Then plays on without the server, and checks it all arrives later.
# Last, finds a Sight and a Photo with the camera, and opens every mini-game, and holds, drags and taps in the ones that depend on it.
set -euo pipefail
app=$1
cd "$(dirname "$0")/../.."
id=com.shortcentral.cluehunt
out=${E2E_OUT:-/tmp/cluehunt-e2e}
mkdir -p "$out"

npx tsx mobile/e2e/server.mts > "$out/server.log" 2>&1 &
npx_pid=$!
until grep -q ready "$out/server.log"; do kill -0 $npx_pid; sleep 1; done
server=$(lsof -ti tcp:3000 -s tcp:listen)
phone=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; print(next(d["udid"] for r in json.load(sys.stdin)["devices"].values() for d in r if d["name"] == "iPhone 17"))')
trap 'xcrun simctl io $phone screenshot "$out/last.png" || true; maestro --device $phone hierarchy > "$out/last-hierarchy.json" 2>&1 || true; kill -CONT $server; kill $server; xcrun simctl shutdown $phone || true' EXIT

start_phone() { xcrun simctl boot "$phone"; xcrun simctl bootstatus "$phone" > /dev/null; }
reopen() { xcrun simctl terminate "$phone" $id || true; xcrun simctl launch "$phone" $id > /dev/null; }
# A real phone sends a fresh position every second or so; one fixed position goes stale, and the app ignores old ones.
# So creep along at 1 cm a second, starting from the same spot each time.
stand() { xcrun simctl location "$phone" start --speed=0.01 --interval=1 52.909853,0.553637 52.910053,0.553637; }
flow() { stand; echo "== $1${2:+ ($2)} $(sysctl -n vm.loadavg)"; (cd "$out" && maestro --device "$phone" test --debug-output "$out/$1${2:+-$2}" "$OLDPWD/mobile/e2e/$1.yaml"); }

# GitHub's Macs crawl for the first minutes after starting a simulator: taps get lost, and a server's first
# answer can take longer than the app waits. So answer one of each request first, and wait for the load to drop.
settle() {
  for i in $(seq 90); do
    [ "$(sysctl -n vm.loadavg | awk '{print int($2)}')" -lt 8 ] && break
    [ $((i % 12)) = 1 ] && uptime
    sleep 10
  done
  echo "settled: $(uptime)"
}
start_phone
xcrun simctl install "$phone" "$app"
curl -sf -o /dev/null -H 'content-type: application/json' -d '{"code":"LOVE"}' localhost:3000/api/lookup
curl -sf -o /dev/null localhost:3000/api/play/simulator
curl -s -o /dev/null -H 'content-type: application/json' -d '{"name":"","mode":"solo"}' localhost:3000/api/play/simulator/join
settle
flow join
for n in 1 2 3 4 5 6; do reopen; flow again "closed-$n"; done
xcrun simctl shutdown "$phone"; start_phone; settle; reopen; flow again restarted
xcrun simctl install "$phone" "$app"; reopen; flow again updated

echo "Opened the hunt again 8 times. First taps that did nothing: $(find "$out" -name 'tap-lost*.png' | wc -l)"

kill -STOP "$server"
flow offline
reopen
flow minigame
kill -CONT "$server"
for _ in $(seq 30); do
  curl -sm 5 localhost:3000/e2e/events > "$out/events.json" || true
  if grep -q 'solved:pool' "$out/events.json" && grep -q 'found:snooker' "$out/events.json"; then
    echo "Everything done without the server has arrived"; arrived=1; break
  fi
  sleep 2
done
[ -n "${arrived:-}" ] || { echo "The server never got what was done without it:"; cat "$out/events.json"; exit 1; }

# One that fails doesn't stop the others from being tried.
failed=
flow look || failed="$failed look"
flow games || failed="$failed games"
flow demo || failed="$failed demo"
[ -z "$failed" ] || { echo "Failed:$failed"; exit 1; }
kept=$(xcrun simctl get_app_container "$phone" $id data)/Documents/pictures
[ -n "$(find "$kept" -type f ! -name '*.part' -size +1k)" ] || { echo "The jigsaw picture was not kept on the phone:"; ls -la "$kept"; exit 1; }
echo "A Sight and a Photo are recognised, all 19 mini-games open, and the jigsaw picture is kept on the phone"
