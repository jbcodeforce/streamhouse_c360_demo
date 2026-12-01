#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# start_monitoring.sh
# Starts the local monitoring stack described in docker_compose.yml
# (Prometheus + Grafana) with the Apple Container CLI (`container`).
#
# Prometheus scrapes the Confluent Cloud Metrics API. Its config is rendered at
# every start from ./prometheus/prometheus.yml.tpl into ./prometheus/prometheus.yml
# (gitignored: it contains the API secret) using env variables, falling back to
# `terraform output` of IaC/ccloud for the resource IDs.
# Grafana is provisioned from ./grafana/{datasources,dashboards}.
#
# Usage:
#   ./start_monitoring.sh            start (or restart) Prometheus and Grafana
#   ./start_monitoring.sh --reset    recreate containers AND wipe data volumes
#   ./start_monitoring.sh --stop     stop and remove containers (volumes kept; see also stop_monitoring.sh)
#   ./start_monitoring.sh --purge    stop and remove containers, volumes, network
#   ./start_monitoring.sh --logs     tail Prometheus and Grafana logs
#
# Prometheus config values (env var wins, else fallback):
#   CONFLUENT_METRICS_API_KEY / _SECRET   Cloud API key with the MetricsViewer role
#                                         (fallback: CONFLUENT_CLOUD_API_KEY / _SECRET,
#                                         read from env or ~/.confluent/.env)
#   CONFLUENT_KAFKA_CLUSTER_ID            (fallback: terraform output kafka_id)
#   CONFLUENT_SCHEMA_REGISTRY_ID          (fallback: terraform output schema_registry_id)
#   CONFLUENT_FLINK_COMPUTE_POOL_IDS      comma-separated (fallback: terraform outputs
#                                         flink_compute_pool_id, flink_crm_compute_pool_id,
#                                         flink_sn_compute_pool_id)
#   CONFLUENT_ENV_FILE                    env file with the cloud API key
#                                         (default: ~/.confluent/.env)
#
# Environment (optional overrides):
#   PROMETHEUS_PORT        Host port for Prometheus (default: 9090)
#   GRAFANA_PORT           Host port for Grafana (default: 3002)
#   GRAFANA_ADMIN_PASSWORD Grafana admin password (default: admin)
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CCLOUD_TF_DIR="${SCRIPT_DIR}/../../ccloud"
CONFLUENT_ENV_FILE="${CONFLUENT_ENV_FILE:-${HOME}/.confluent/.env}"
PROM_TEMPLATE="${SCRIPT_DIR}/prometheus/prometheus.yml.tpl"
PROM_CONFIG="${SCRIPT_DIR}/prometheus/prometheus.yml"
GRAFANA_GEN_DIR="${SCRIPT_DIR}/grafana/.generated/datasources"

# ── Configuration (mirrors docker_compose.yml) ─────────────────────────────────
NETWORK_NAME="monitoring"

PROM_CONTAINER="c360-prometheus"
PROM_IMAGE="docker.io/prom/prometheus:latest"
PROM_PORT="${PROMETHEUS_PORT:-9090}"
PROM_VOLUME="prometheus-data"

GRAFANA_CONTAINER="c360-grafana"
GRAFANA_IMAGE="docker.io/grafana/grafana:latest"
GRAFANA_PORT="${GRAFANA_PORT:-3002}"
GRAFANA_VOLUME="grafana-data"
GRAFANA_ADMIN_PASSWORD="${GRAFANA_ADMIN_PASSWORD:-admin}"

# ── Helpers ────────────────────────────────────────────────────────────────────
log()  { echo "[$(date '+%H:%M:%S')] $*"; }
err()  { echo "[$(date '+%H:%M:%S')] ERROR: $*" >&2; }
warn() { echo "[$(date '+%H:%M:%S')] WARN:  $*"; }

container_exists() {
  container list --all --format json 2>/dev/null | grep -q "\"$1\""
}

container_running() {
  container list --format json 2>/dev/null | grep -q "\"$1\""
}

volume_exists() {
  container volume list --format json 2>/dev/null | grep -q "\"$1\""
}

network_exists() {
  container network list --format json 2>/dev/null | grep -q "\"${NETWORK_NAME}\""
}

stop_and_remove() {
  local name="$1"
  if container_running "${name}"; then
    log "Stopping container '${name}' …"
    container stop "${name}"
  fi
  if container_exists "${name}"; then
    log "Removing container '${name}' …"
    container delete "${name}"
  fi
}

remove_volume() {
  if volume_exists "$1"; then
    log "Removing volume '$1' …"
    container volume delete "$1"
  fi
}

# Fresh volumes are root-owned, but Prometheus (nobody, 65534) and Grafana (472)
# run as non-root. A one-shot root container hands the volume to the right uid
# on creation, so the long-running containers never need root.
# Usage: ensure_volume <volume> <uid:gid> <image>
ensure_volume() {
  local volume="$1" owner="$2" image="$3"
  if ! volume_exists "${volume}"; then
    log "Creating volume '${volume}' (owner ${owner}) …"
    container volume create "${volume}" >/dev/null
    container run --rm --user 0:0 --entrypoint chown \
      --volume "${volume}:/data" "${image}" -R "${owner}" /data >/dev/null
  fi
}

# Prints `terraform output -raw <name>` of IaC/ccloud, or nothing if unavailable.
tf_output() {
  [[ -d "${CCLOUD_TF_DIR}" ]] || return 0
  terraform -chdir="${CCLOUD_TF_DIR}" output -raw "$1" 2>/dev/null || true
}

# Reads a single KEY=value assignment from the Confluent env file (no sourcing).
env_file_value() {
  [[ -f "${CONFLUENT_ENV_FILE}" ]] || return 0
  grep -E "^$1=" "${CONFLUENT_ENV_FILE}" | tail -1 | cut -d= -f2- | sed -E 's/^["'"'"']//; s/["'"'"']$//' || true
}

# Renders prometheus.yml from the template using env vars, then terraform outputs.
render_prometheus_config() {
  [[ -f "${PROM_TEMPLATE}" ]] || { err "Missing ${PROM_TEMPLATE}"; exit 1; }

  local key="${CONFLUENT_METRICS_API_KEY:-${CONFLUENT_CLOUD_API_KEY:-$(env_file_value CONFLUENT_CLOUD_API_KEY)}}"
  local secret="${CONFLUENT_METRICS_API_SECRET:-${CONFLUENT_CLOUD_API_SECRET:-$(env_file_value CONFLUENT_CLOUD_API_SECRET)}}"
  local kafka_id="${CONFLUENT_KAFKA_CLUSTER_ID:-$(tf_output kafka_id)}"
  local sr_id="${CONFLUENT_SCHEMA_REGISTRY_ID:-$(tf_output schema_registry_id)}"
  local pools="${CONFLUENT_FLINK_COMPUTE_POOL_IDS:-}"
  if [[ -z "${pools}" ]]; then
    local out id
    for out in flink_compute_pool_id flink_crm_compute_pool_id flink_sn_compute_pool_id; do
      id="$(tf_output "${out}")"
      [[ -n "${id}" ]] && pools="${pools:+${pools},}${id}"
    done
  fi

  local missing=()
  [[ -n "${key}" ]]      || missing+=("CONFLUENT_METRICS_API_KEY (or CONFLUENT_CLOUD_API_KEY)")
  [[ -n "${secret}" ]]   || missing+=("CONFLUENT_METRICS_API_SECRET (or CONFLUENT_CLOUD_API_SECRET)")
  [[ -n "${kafka_id}" ]] || missing+=("CONFLUENT_KAFKA_CLUSTER_ID (or terraform output kafka_id)")
  [[ -n "${sr_id}" ]]    || missing+=("CONFLUENT_SCHEMA_REGISTRY_ID (or terraform output schema_registry_id)")
  [[ -n "${pools}" ]]    || missing+=("CONFLUENT_FLINK_COMPUTE_POOL_IDS (or terraform output flink_compute_pool_id)")
  if [[ ${#missing[@]} -gt 0 ]]; then
    err "Cannot render prometheus.yml, missing values:"
    printf '    - %s\n' "${missing[@]}" >&2
    err "Export them, or run 'scripts/tf.sh apply' so IaC/ccloud has outputs."
    exit 1
  fi

  log "Rendering prometheus.yml (kafka=${kafka_id}, schema registry=${sr_id}, flink pools=${pools}) …"
  P_KEY="${key}" P_SECRET="${secret}" P_KAFKA="${kafka_id}" P_SR="${sr_id}" P_POOLS="${pools}" \
  P_TEMPLATE="${PROM_TEMPLATE}" P_OUT="${PROM_CONFIG}" python3 - <<'PY'
import json, os, re
e = os.environ

def q(v):  # YAML double-quoted scalar (JSON string syntax is valid YAML)
    return json.dumps(v)

subs = {
    "CONFLUENT_METRICS_API_KEY": q(e["P_KEY"]),
    "CONFLUENT_METRICS_API_SECRET": q(e["P_SECRET"]),
    "CONFLUENT_KAFKA_CLUSTER_ID": q(e["P_KAFKA"]),
    "CONFLUENT_SCHEMA_REGISTRY_ID": q(e["P_SR"]),
}
pools = [p.strip() for p in e["P_POOLS"].split(",") if p.strip()]

out = []
for line in open(e["P_TEMPLATE"]).read().splitlines():
    if line.lstrip().startswith("#"):
        continue  # drop template comments (they mention the placeholders)
    if "${CONFLUENT_FLINK_COMPUTE_POOL_IDS}" in line:
        out += [line.replace("${CONFLUENT_FLINK_COMPUTE_POOL_IDS}", q(p)) for p in pools]
        continue
    out.append(re.sub(r"\$\{(\w+)\}", lambda m: subs[m.group(1)], line))

path = e["P_OUT"]
fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o644)
with os.fdopen(fd, "w") as f:
    f.write("# GENERATED by start_monitoring.sh from prometheus.yml.tpl: do not edit.\n")
    f.write("\n".join(out) + "\n")
os.chmod(path, 0o644)
PY
}

# Prints the IPv4 address of a running container.
container_ip() {
  container list --format json | python3 -c '
import json, sys
for c in json.load(sys.stdin):
    if c["configuration"]["id"] == sys.argv[1]:
        print(c["status"]["networks"][0]["ipv4Address"].split("/")[0])
        break
' "$1"
}

# Apple `container` has no name resolution between containers, so the
# datasource URL host (http://prometheus:9090 in the compose-style file) is
# replaced by Prometheus' IP in a generated copy that Grafana mounts instead.
render_grafana_datasources() {
  local prom_ip
  prom_ip="$(container_ip "${PROM_CONTAINER}")"
  [[ -n "${prom_ip}" ]] || { err "Could not determine the IP of '${PROM_CONTAINER}'."; exit 1; }
  rm -rf "${GRAFANA_GEN_DIR}"
  mkdir -p "${GRAFANA_GEN_DIR}"
  local f
  for f in "${SCRIPT_DIR}"/grafana/datasources/*; do
    [[ -f "${f}" ]] || continue
    sed -E "s#http://(c360-)?prometheus:9090#http://${prom_ip}:9090#g" "${f}" > "${GRAFANA_GEN_DIR}/$(basename "${f}")"
  done
  log "Grafana datasource -> http://${prom_ip}:9090"
}

wait_for_http() {
  local name="$1" url="$2" max_wait="${3:-60}" elapsed=0
  log "Waiting for ${name} (${url}) …"
  until curl -fs --max-time 2 "${url}" >/dev/null 2>&1; do
    if ! container_running "${name}"; then
      err "Container '${name}' exited. Last log lines:"
      container logs "${name}" 2>&1 | tail -10 >&2 || true
      exit 1
    fi
    if [[ ${elapsed} -ge ${max_wait} ]]; then
      err "${name} did not become ready within ${max_wait}s. Check:  $0 --logs"
      exit 1
    fi
    sleep 2
    elapsed=$((elapsed + 2))
  done
  log "${name} is ready (${elapsed}s)."
}

# ── Argument parsing ───────────────────────────────────────────────────────────
DO_STOP=false
DO_RESET=false
DO_PURGE=false
DO_LOGS=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --stop)   DO_STOP=true; shift ;;
    --reset)  DO_RESET=true; shift ;;
    --purge)  DO_PURGE=true; shift ;;
    --logs)   DO_LOGS=true; shift ;;
    *)        err "Unknown option: $1"; exit 1 ;;
  esac
done

if [[ "${DO_LOGS}" == true ]]; then
  for name in "${PROM_CONTAINER}" "${GRAFANA_CONTAINER}"; do
    echo "── ${name} ──"
    container logs "${name}" 2>&1 | tail -30 || true
  done
  exit 0
fi

if [[ "${DO_STOP}" == true ]]; then
  stop_and_remove "${GRAFANA_CONTAINER}"
  stop_and_remove "${PROM_CONTAINER}"
  log "✅ Monitoring containers stopped and removed (data volumes kept)."
  exit 0
fi

if [[ "${DO_PURGE}" == true ]]; then
  stop_and_remove "${GRAFANA_CONTAINER}"
  stop_and_remove "${PROM_CONTAINER}"
  remove_volume "${GRAFANA_VOLUME}"
  remove_volume "${PROM_VOLUME}"
  if network_exists; then
    log "Removing network '${NETWORK_NAME}' …"
    container network delete "${NETWORK_NAME}"
  fi
  log "✅ Monitoring containers, volumes and network removed."
  exit 0
fi

if [[ "${DO_RESET}" == true ]]; then
  log "--reset: tearing down containers and data volumes …"
  stop_and_remove "${GRAFANA_CONTAINER}"
  stop_and_remove "${PROM_CONTAINER}"
  remove_volume "${GRAFANA_VOLUME}"
  remove_volume "${PROM_VOLUME}"
fi

# ── Prerequisites ──────────────────────────────────────────────────────────────
render_prometheus_config
# Bind-mount sources must exist.
mkdir -p "${SCRIPT_DIR}/grafana/datasources" "${SCRIPT_DIR}/grafana/dashboards"

if ! network_exists; then
  log "Creating network '${NETWORK_NAME}' …"
  container network create "${NETWORK_NAME}" >/dev/null
fi
ensure_volume "${PROM_VOLUME}" 65534:65534 "${PROM_IMAGE}"
ensure_volume "${GRAFANA_VOLUME}" 472:0 "${GRAFANA_IMAGE}"

# ── Prometheus ─────────────────────────────────────────────────────────────────
# Containers are recreated on every start so config changes are always applied;
# state lives in the named volumes.
stop_and_remove "${PROM_CONTAINER}"
log "Starting Prometheus on port ${PROM_PORT} …"
container run \
  --detach \
  --name "${PROM_CONTAINER}" \
  --network "${NETWORK_NAME}" \
  --publish "127.0.0.1:${PROM_PORT}:9090" \
  --dns 8.8.8.8 \
  --dns 1.1.1.1 \
  --volume "${SCRIPT_DIR}/prometheus:/etc/prometheus" \
  --volume "${PROM_VOLUME}:/prometheus" \
  "${PROM_IMAGE}" \
    --config.file=/etc/prometheus/prometheus.yml \
    --storage.tsdb.path=/prometheus \
    --web.console.libraries=/etc/prometheus/console_libraries \
    --web.console.templates=/etc/prometheus/consoles \
    --storage.tsdb.retention.time=15d \
    --web.enable-lifecycle >/dev/null
wait_for_http "${PROM_CONTAINER}" "http://localhost:${PROM_PORT}/-/ready" 60

# ── Grafana (depends on Prometheus) ────────────────────────────────────────────
render_grafana_datasources
stop_and_remove "${GRAFANA_CONTAINER}"
log "Starting Grafana on port ${GRAFANA_PORT} …"
container run \
  --detach \
  --name "${GRAFANA_CONTAINER}" \
  --network "${NETWORK_NAME}" \
  --publish "127.0.0.1:${GRAFANA_PORT}:3000" \
  --dns 8.8.8.8 \
  --dns 1.1.1.1 \
  --volume "${GRAFANA_GEN_DIR}:/etc/grafana/provisioning/datasources" \
  --volume "${SCRIPT_DIR}/grafana/dashboards:/etc/grafana/provisioning/dashboards" \
  --volume "${GRAFANA_VOLUME}:/var/lib/grafana" \
  --env GF_SECURITY_ADMIN_PASSWORD="${GRAFANA_ADMIN_PASSWORD}" \
  --env GF_DASHBOARDS_DEFAULT_HOME_DASHBOARD_PATH=/etc/grafana/provisioning/dashboards/dashboard.json \
  "${GRAFANA_IMAGE}" >/dev/null
wait_for_http "${GRAFANA_CONTAINER}" "http://localhost:${GRAFANA_PORT}/api/health" 90

# ── Summary ────────────────────────────────────────────────────────────────────
echo ""
echo "  Prometheus : http://localhost:${PROM_PORT}"
echo "  Grafana    : http://localhost:${GRAFANA_PORT}  (admin / ${GRAFANA_ADMIN_PASSWORD})"
echo ""
echo "  Logs  : $0 --logs"
echo "  Stop  : $0 --stop     (keeps data)"
echo "  Purge : $0 --purge    (removes data volumes and network)"
echo ""
