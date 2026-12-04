#!/usr/bin/env bash
# Waits for the Connect REST API, applies the postgres-cdc and postgres-outbox
# connectors with idempotent PUTs (same configs as start_debezium.sh) and waits
# for RUNNING.
# Runs inside the one-shot `debezium-connector` compose service.
set -euo pipefail

CONNECT_URL="${CONNECT_URL:-http://debezium:8083}"
CONNECTOR_NAME="${CONNECTOR_NAME:-postgres-cdc}"
SR_AUTH="${SCHEMA_REGISTRY_API_KEY}:${SCHEMA_REGISTRY_API_SECRET}"

log() { echo "[$(date '+%H:%M:%S')] $*"; }

log "Waiting for the Connect REST API at ${CONNECT_URL} ..."
for _ in $(seq 1 60); do
  curl -fs --max-time 2 "${CONNECT_URL}/connector-plugins" 2>/dev/null | grep -q PostgresConnector && break
  sleep 2
done
curl -fs --max-time 2 "${CONNECT_URL}/connector-plugins" | grep -q PostgresConnector \
  || { log "ERROR: Connect REST API not ready"; exit 1; }

PG_OUTBOX_PUBLICATION="${PG_OUTBOX_PUBLICATION:-c360_outbox_publication}"
PG_OUTBOX_SLOT="${PG_OUTBOX_SLOT:-debezium_outbox_slot}"

# UBI minimal has no python; build the JSON with the shell. The outbox connector
# routes outbox_events rows to <aggregate_type>.events (e.g. account.events) with
# the outbox.EventRouter SMT; the payload column already holds Avro in the
# Confluent wire format, so BinaryDataConverter passes it through unchanged.
common() {
  cat <<EOF
  "connector.class": "io.debezium.connector.postgresql.PostgresConnector",
  "tasks.max": "1",
  "database.hostname": "${PG_HOST}",
  "database.port": "5432",
  "database.user": "${PG_USER}",
  "database.password": "${PG_PASSWORD}",
  "database.dbname": "${PG_DB}",
  "plugin.name": "pgoutput",
  "publication.autocreate.mode": "disabled",
  "snapshot.mode": "initial",
  "topic.creation.enable": "true",
  "topic.creation.default.replication.factor": "3",
  "topic.creation.default.partitions": "6",
  "topic.creation.default.cleanup.policy": "delete",
EOF
}

cdc_config() {
  cat <<EOF
{
$(common)
  "publication.name": "${PG_PUBLICATION}",
  "slot.name": "${PG_SLOT}",
  "table.include.list": "public.accounts,public.cards,public.customers,public.transactions",
  "tombstones.on.delete": "true",
  "topic.prefix": "cdc",
  "key.converter": "io.confluent.connect.avro.AvroConverter",
  "key.converter.schema.registry.url": "${SCHEMA_REGISTRY_URL}",
  "key.converter.basic.auth.credentials.source": "USER_INFO",
  "key.converter.basic.auth.user.info": "${SR_AUTH}",
  "value.converter": "io.confluent.connect.avro.AvroConverter",
  "value.converter.schema.registry.url": "${SCHEMA_REGISTRY_URL}",
  "value.converter.basic.auth.credentials.source": "USER_INFO",
  "value.converter.basic.auth.user.info": "${SR_AUTH}"
}
EOF
}

outbox_config() {
  cat <<EOF
{
$(common)
  "publication.name": "${PG_OUTBOX_PUBLICATION}",
  "slot.name": "${PG_OUTBOX_SLOT}",
  "table.include.list": "public.outbox_events",
  "tombstones.on.delete": "false",
  "topic.prefix": "outbox",
  "transforms": "outbox",
  "transforms.outbox.type": "io.debezium.transforms.outbox.EventRouter",
  "transforms.outbox.table.field.event.id": "id",
  "transforms.outbox.table.field.event.key": "aggregate_id",
  "transforms.outbox.table.field.event.payload": "payload",
  "transforms.outbox.route.by.field": "aggregate_type",
  "transforms.outbox.route.topic.regex": "(?<routedByValue>.*)",
  "transforms.outbox.route.topic.replacement": "\${routedByValue}.events",
  "transforms.outbox.table.fields.additional.placement": "event_type:header:event_type",
  "key.converter": "org.apache.kafka.connect.storage.StringConverter",
  "value.converter": "io.debezium.converters.BinaryDataConverter",
  "value.converter.delegate.converter.type": "io.confluent.connect.avro.AvroConverter",
  "value.converter.delegate.converter.type.schema.registry.url": "${SCHEMA_REGISTRY_URL}",
  "value.converter.delegate.converter.type.basic.auth.credentials.source": "USER_INFO",
  "value.converter.delegate.converter.type.basic.auth.user.info": "${SR_AUTH}"
}
EOF
}

apply_connector() {
  local name="$1" config_fn="$2" code status
  log "Applying connector '${name}' ..."
  code="$(curl -s -o /tmp/resp.json -w '%{http_code}' -X PUT \
    "${CONNECT_URL}/connectors/${name}/config" \
    -H "Content-Type: application/json" --data-binary @- <<<"$("${config_fn}")")"
  if [[ "${code}" != "200" && "${code}" != "201" ]]; then
    log "ERROR: connector '${name}' request failed (HTTP ${code})"
    cat /tmp/resp.json >&2
    exit 1
  fi

  for _ in $(seq 1 30); do
    status="$(curl -s "${CONNECT_URL}/connectors/${name}/status" | tr -d ' \n')"
    if [[ "${status}" == *'"tasks":[{"id":0,"state":"RUNNING"'* ]]; then
      log "Connector '${name}' is RUNNING."
      return 0
    fi
    if [[ "${status}" == *'"state":"FAILED"'* ]]; then
      log "Connector '${name}' failed (are the publications created? run the backend bootstrap). Retrying ..."
      exit 1
    fi
    sleep 2
  done
  log "ERROR: connector '${name}' did not reach RUNNING in time"
  exit 1
}

apply_connector "${CONNECTOR_NAME}" cdc_config
apply_connector "${OUTBOX_CONNECTOR_NAME:-postgres-outbox}" outbox_config
