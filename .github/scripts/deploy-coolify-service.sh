#!/usr/bin/env bash
set -euo pipefail

: "${COOLIFY_API_BASE_URL:?Set COOLIFY_API_BASE_URL}"
: "${COOLIFY_API_TOKEN:?Set COOLIFY_API_TOKEN}"
: "${COOLIFY_SERVICE_UUID:?Set COOLIFY_SERVICE_UUID}"

service_url="${COOLIFY_API_BASE_URL%/}/api/v1/services/${COOLIFY_SERVICE_UUID}"
health_url="${CLUEHUNT_HEALTH_URL:-https://hunt.shortcentral.com/healthz}"
response_file="$(mktemp)"
trap 'rm -f "$response_file"' EXIT

request_headers=(
  --header "Authorization: Bearer $COOLIFY_API_TOKEN"
  --header 'Accept: application/json'
)
if [[ -n "${CF_ACCESS_CLIENT_ID:-}" && -n "${CF_ACCESS_CLIENT_SECRET:-}" ]]; then
  request_headers+=(
    --header "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID"
    --header "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET"
  )
fi

request() {
  local method="${2:-POST}"
  curl --silent --show-error --max-time 30 --output "$response_file" \
    --write-out '%{http_code}' --request "$method" \
    "${request_headers[@]}" "$1"
}

if [[ -n "${COOLIFY_IMAGE_TAG:-}" ]]; then
  image_payload="$(
    jq --null-input --compact-output --arg value "$COOLIFY_IMAGE_TAG" \
      '{data: [{key: "CLUEHUNT_IMAGE_TAG", value: $value}]}'
  )"
  image_status="$(
    curl --silent --show-error --max-time 30 --output "$response_file" \
      --write-out '%{http_code}' --request PATCH \
      "${request_headers[@]}" --header 'Content-Type: application/json' \
      --data "$image_payload" "${service_url}/envs/bulk"
  )"
  if [[ "$image_status" != 201 ]]; then
    cat "$response_file"
    echo "Coolify image-tag update failed with HTTP $image_status" >&2
    exit 1
  fi
  echo "Coolify will deploy ${COOLIFY_IMAGE_TAG}."
fi

# Coolify 4.0.0's /restart path schedules Docker cleanup concurrently with
# image pulls. That can delete a layer during pull and leave the service down.
stop_status="$(request "${service_url}/stop?docker_cleanup=false")"
if [[ "$stop_status" != 200 ]] &&
  ! { [[ "$stop_status" == 400 ]] && grep -q 'already stopped' "$response_file"; }; then
  cat "$response_file"
  echo "Coolify stop failed with HTTP $stop_status" >&2
  exit 1
fi

# The stop endpoint only queues the operation. Wait for Coolify to report that
# its service containers have exited before queuing a new start.
stopped=false
for ((attempt = 1; attempt <= 36; attempt++)); do
  service_http_status="$(request "$service_url" GET)"
  if [[ "$service_http_status" != 200 ]]; then
    cat "$response_file"
    echo "Coolify service status failed with HTTP $service_http_status" >&2
    exit 1
  fi
  service_status="$(jq -r '.status // empty' "$response_file")"
  if [[ "$service_status" == exited || "$service_status" == exited:* ]]; then
    stopped=true
    echo 'Coolify service has stopped.'
    break
  fi
  sleep 5
done
if [[ "$stopped" != true ]]; then
  echo "Coolify service did not stop within three minutes (last status: ${service_status:-unknown})." >&2
  exit 1
fi

started=false
for ((attempt = 1; attempt <= 36; attempt++)); do
  start_status="$(request "${service_url}/start")"
  if [[ "$start_status" == 200 ]]; then
    started=true
    break
  fi
  if [[ "$start_status" != 400 ]] || ! grep -q 'already running' "$response_file"; then
    cat "$response_file"
    echo "Coolify start failed with HTTP $start_status" >&2
    exit 1
  fi
  sleep 5
done
if [[ "$started" != true ]]; then
  echo 'Coolify did not accept the service start within three minutes.' >&2
  exit 1
fi

for ((attempt = 1; attempt <= 90; attempt++)); do
  health_status="$(curl --silent --show-error --max-time 10 --output "$response_file" \
    --write-out '%{http_code}' "$health_url" || true)"
  if [[ "$health_status" == 200 ]] && grep -q '"status":"ok"' "$response_file"; then
    echo 'Cluehunt is healthy after Coolify deployment.'
    exit 0
  fi
  sleep 10
done
echo 'Cluehunt did not become healthy within 15 minutes; inspect the Coolify Service.' >&2
exit 1
