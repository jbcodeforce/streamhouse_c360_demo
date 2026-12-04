"""Transactional outbox: write domain events in the same transaction as state.

``enqueue`` inserts one row into ``outbox_events`` using the caller's cursor, so
the event commits (or rolls back) atomically with the business change. Debezium
(connector ``postgres-outbox``, ``outbox.EventRouter`` SMT) reads the WAL and
publishes the payload to the topic ``<aggregate_type>.events``, keyed by
``aggregate_id``. The row is deleted in the same transaction: the insert is still
in the WAL, so the table stays empty and never grows.

The payload is Avro in the Confluent wire format (magic byte, schema id, Avro
body) stored as ``bytea``. The schema is **not** registered here: Terraform
(``IaC/schemas``) registers it under the subject ``<aggregate_type>.events-value``
and this module looks up the latest version (cached after the first call).
"""

from __future__ import annotations

import io
import json
import logging
import struct
import threading
from uuid import UUID

import fastavro
from confluent_kafka.schema_registry import SchemaRegistryClient

import db
from config import settings

logger = logging.getLogger("c360.outbox")

# Dedicated publication/slot: the outbox connector needs a different value
# converter than the table CDC connector, so it runs separately.
OUTBOX_PUBLICATION = "c360_outbox_publication"

_MAGIC_BYTE = b"\x00"

_DDL_STATEMENTS = [
    """
    CREATE TABLE IF NOT EXISTS outbox_events (
        id              UUID            PRIMARY KEY,
        aggregate_type  VARCHAR(100)    NOT NULL,
        aggregate_id    VARCHAR(100)    NOT NULL,
        event_type      VARCHAR(100)    NOT NULL,
        payload         BYTEA           NOT NULL,
        created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
    )
    """,
]

_INSERT_SQL = (
    "INSERT INTO outbox_events (id, aggregate_type, aggregate_id, event_type, payload) "
    "VALUES (%s, %s, %s, %s, %s)"
)

_serializer_lock = threading.Lock()
_serializers: dict[str, tuple[int, object]] = {}
_sr_client: SchemaRegistryClient | None = None


def init_db() -> None:
    db.init_schema(_DDL_STATEMENTS, cdc_table="outbox_events", publication=OUTBOX_PUBLICATION)


def subject_for(aggregate_type: str) -> str:
    """Schema Registry subject of the aggregate's event topic (``<type>.events``)."""
    return f"{aggregate_type}.events-value"


def _client() -> SchemaRegistryClient:
    global _sr_client
    if _sr_client is None:
        if not settings.SCHEMA_REGISTRY_URL:
            raise RuntimeError("SCHEMA_REGISTRY_URL is not configured; cannot serialize outbox events")
        _sr_client = SchemaRegistryClient(
            {
                "url": settings.SCHEMA_REGISTRY_URL,
                "basic.auth.user.info": (
                    f"{settings.SCHEMA_REGISTRY_API_KEY}:{settings.SCHEMA_REGISTRY_API_SECRET}"
                ),
            }
        )
    return _sr_client


def _load_schema(subject: str) -> tuple[int, object]:
    with _serializer_lock:
        cached = _serializers.get(subject)
        if cached is None:
            registered = _client().get_latest_version(subject)
            parsed = fastavro.parse_schema(json.loads(registered.schema.schema_str))
            cached = (registered.schema_id, parsed)
            _serializers[subject] = cached
            logger.info("Loaded outbox schema for subject %s (id=%s)", subject, registered.schema_id)
        return cached


def serialize(subject: str, record: dict) -> bytes:
    """Encode *record* with the latest registered schema (Confluent wire format)."""
    schema_id, parsed = _load_schema(subject)
    buf = io.BytesIO()
    buf.write(_MAGIC_BYTE)
    buf.write(struct.pack(">I", schema_id))
    fastavro.schemaless_writer(buf, parsed, record)
    return buf.getvalue()


def enqueue(cur, aggregate_type: str, aggregate_id: UUID | str, event: dict) -> None:
    """Insert *event* into the outbox using *cur* (the caller's transaction).

    *event* must carry ``event_id`` and ``event_type`` and match the registered
    Avro schema. A failure here (e.g. schema missing) aborts the caller's
    transaction, so state and events never diverge.
    """
    payload = serialize(subject_for(aggregate_type), event)
    event_id = str(event["event_id"])
    cur.execute(
        _INSERT_SQL,
        (event_id, aggregate_type, str(aggregate_id), event["event_type"], payload),
    )
    # Debezium reads the INSERT from the WAL; the row itself is not needed.
    cur.execute("DELETE FROM outbox_events WHERE id = %s", (event_id,))
