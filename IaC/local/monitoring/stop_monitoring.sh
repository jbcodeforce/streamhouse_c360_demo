#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# stop_monitoring.sh
# Stops and removes the local monitoring containers (Grafana, then Prometheus)
# started by start_monitoring.sh. Data volumes are kept by default.
#
# Usage:
#   ./stop_monitoring.sh           stop and remove containers (volumes kept)
#   ./stop_monitoring.sh --purge   also remove data volumes, network and the
#                                  rendered prometheus/prometheus.yml
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

NETWORK_NAME="monitoring"
PROM_CONTAINER="c360-prometheus"
GRAFANA_CONTAINER="c360-grafana"
PROM_VOLUME="prometheus-data"
GRAFANA_VOLUME="grafana-data"
PROM_CONFIG="${SCRIPT_DIR}/prometheus/prometheus.yml"

log()  { echo "[$(date '+%H:%M:%S')] $*"; }
err()  { echo "[$(date '+%H:%M:%S')] ERROR: $*" >&2; }
warn() { echo "[$(date '+%H:%M:%S')] WARN:  $*"; }

container_exists()  { container list --all --format json 2>/dev/null | grep -q "\"$1\""; }
container_running() { container list --format json 2>/dev/null | grep -q "\"$1\""; }
volume_exists()     { container volume list --format json 2>/dev/null | grep -q "\"$1\""; }
network_exists()    { container network list --format json 2>/dev/null | grep -q "\"${NETWORK_NAME}\""; }

stop_and_remove() {
  local name="$1"
  if ! container_exists "${name}"; then
    warn "Container '${name}' not found — nothing to stop."
    return 0
  fi
  if container_running "${name}"; then
    log "Stopping container '${name}' …"
    container stop "${name}" >/dev/null
  fi
  log "Removing container '${name}' …"
  container delete "${name}" >/dev/null
}

DO_PURGE=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --purge) DO_PURGE=true; shift ;;
    *)       err "Unknown option: $1"; exit 1 ;;
  esac
done

stop_and_remove "${GRAFANA_CONTAINER}"
stop_and_remove "${PROM_CONTAINER}"

if [[ "${DO_PURGE}" == true ]]; then
  for vol in "${GRAFANA_VOLUME}" "${PROM_VOLUME}"; do
    if volume_exists "${vol}"; then
      log "Removing volume '${vol}' …"
      container volume delete "${vol}" >/dev/null
    fi
  done
  if network_exists; then
    log "Removing network '${NETWORK_NAME}' …"
    container network delete "${NETWORK_NAME}" >/dev/null
  fi
  rm -f "${PROM_CONFIG}"
  rm -rf "${SCRIPT_DIR}/grafana/.generated"
  log "✅ Monitoring containers, volumes, network and rendered config removed."
else
  log "✅ Monitoring containers stopped and removed (data volumes kept)."
  log "   Wipe data too: $0 --purge"
fi
