#!/usr/bin/env bash
# One part of the iPhone check, from a clean start: a new server, and the app newly installed. Run by run.sh.
#   ios-part.sh <path to Cluehunt.app> <part> <which try>
#     basics       joins and answers the phone's questions, then plays on without the server; it all arrives later
#     permissions  iOS asks for the camera and location once only: not after closing the app, restarting the phone or an update
#     camera       finds a Sight and a Photo, and looks round the other tabs
#     games        opens every mini-game, and holds, drags and taps in the ones that depend on it
#     demo         the demo hunt, the small print, reporting a problem and deleting your details
set -euo pipefail
app=$1 part=$2
root=$(cd "$(dirname "$0")/../.." && pwd)
. "$root/mobile/e2e/lib.sh"
id=com.shortcentral.cluehunt

# GitHub's Macs crawl for the first minutes after starting a simulator: taps get lost, and a server's first
# answer can take longer than the app waits. So wait for the load to drop.
settle() {
  xcrun simctl bootstatus "$phone" > /dev/null
  for i in $(seq 90); do
    [ "$(sysctl -n vm.loadavg | awk '{print int($2)}')" -lt 8 ] && break
    [ $((i % 12)) = 1 ] && uptime
    sleep 10
  done
  echo "settled: $(uptime)"
}
if [ "$part" = settle ]; then settle; exit; fi

out="$out/$part-try$3"
mkdir -p "$out"
trap 'xcrun simctl io $phone screenshot "$out/last.png" || true; maestro --device $phone hierarchy > "$out/last-hierarchy.json" 2>&1 || true; stop_server' EXIT
reopen() { xcrun simctl terminate "$phone" $id || true; xcrun simctl launch "$phone" $id > /dev/null; }
# A real phone sends a fresh position every second or so; one fixed position goes stale, and the app ignores old ones.
# So creep along at 1 cm a second, starting from the same spot each time.
stand() { xcrun simctl location "$phone" start --speed=0.01 --interval=1 52.909853,0.553637 52.910053,0.553637; }
flow() { stand; echo "== $1${2:+ ($2)} $(sysctl -n vm.loadavg)"; (cd "$out" && maestro --device "$phone" test --debug-output "$out/$1${2:+-$2}" "$root/mobile/e2e/$1.yaml"); }

xcrun simctl uninstall "$phone" $id || true
xcrun simctl privacy "$phone" reset all $id || true
xcrun simctl install "$phone" "$app"
start_server
# Answer one of each request first: the first is the slowest.
curl -sf -o /dev/null -H 'content-type: application/json' -d '{"code":"LOVE"}' localhost:3000/api/lookup
curl -sf -o /dev/null localhost:3000/api/play/simulator
curl -s -o /dev/null -H 'content-type: application/json' -d '{"name":"","mode":"solo"}' localhost:3000/api/play/simulator/join

case $part in
basics)
  flow join
  reopen
  flow again closed
  kill -STOP "$server"
  flow offline
  reopen
  flow minigame
  kill -CONT "$server"
  for _ in $(seq 30); do
    curl -sm 5 localhost:3000/e2e/events > "$out/events.json" || true
    if grep -q 'solved:pool' "$out/events.json" && grep -q 'found:snooker' "$out/events.json"; then
      echo "Everything done without the server has arrived"; exit 0
    fi
    sleep 2
  done
  echo "The server never got what was done without it:"; cat "$out/events.json"; exit 1;;
permissions)
  flow join
  for n in 1 2 3; do reopen; flow again "closed-$n"; done
  xcrun simctl shutdown "$phone"; xcrun simctl boot "$phone"; settle; reopen; flow again restarted
  xcrun simctl install "$phone" "$app"; reopen; flow again updated
  echo "Opened the hunt again 5 times. First taps that did nothing: $(find "$out" -name 'tap-lost*.png' | wc -l)";;
camera) flow look;;
games)
  flow games
  kept=$(xcrun simctl get_app_container "$phone" $id data)/Documents/pictures
  [ -n "$(find "$kept" -type f ! -name '*.part' -size +1k)" ] || { echo "The jigsaw picture was not kept on the phone:"; ls -la "$kept"; exit 1; };;
demo) flow demo;;
*) echo "No such part: $part"; exit 1;;
esac
