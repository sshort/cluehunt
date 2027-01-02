# Shared by the iPhone and Android checks.

# The server code with its test hunts (server.mts), from the start: nobody has joined. Stopped when the script ends.
start_server() {
  for _ in $(seq 20); do [ -z "$(lsof -ti tcp:3000 -s tcp:listen)" ] && break; sleep 1; done
  (cd "$root" && exec npx tsx mobile/e2e/server.mts) > "$out/server.log" 2>&1 &
  local npx_pid=$!
  until grep -q ready "$out/server.log"; do kill -0 $npx_pid || { cat "$out/server.log"; return 1; }; sleep 1; done
  server=$(lsof -ti tcp:3000 -s tcp:listen)
}
stop_server() { [ -z "${server:-}" ] || { kill -CONT "$server"; kill "$server"; } 2> /dev/null || true; }

note() { echo "$1"; [ -z "${GITHUB_STEP_SUMMARY:-}" ] || echo "- $1" >> "$GITHUB_STEP_SUMMARY"; }

# twice <name> <script> <args>: runs it, and once more from a clean start if it fails, as GitHub's machines are sometimes
# too slow to notice a tap. A second try is always reported, so a fault that comes and goes isn't hidden.
# The script gets the number of the try as its last argument.
twice() {
  local name=$1; shift
  if bash "$@" 1; then note "$name: passed"; return 0; fi
  echo "::warning title=$name needed a second try::What went wrong the first time is in this job's pictures and log."
  if bash "$@" 2; then note "$name: passed, but only at the second try"; return 0; fi
  echo "::error title=$name failed twice::See this job's pictures and log."
  note "$name: FAILED twice"
  return 1
}
