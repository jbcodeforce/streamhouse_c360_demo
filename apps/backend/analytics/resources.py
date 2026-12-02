"""Streamhouse resource inventory for the Analytics page header row.

One card per stage of the pipeline — Capture (Debezium connectors), Transport
(Kafka topics), Transform (Flink statements), Serve (Lightning tables). Each stage
is probed independently and best-effort: a missing credential, an unreachable
endpoint or an unparseable body turns that card into ``available=False`` with an
explanatory ``detail`` — it never raises, so one broken stage cannot blank the row.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import Literal

import httpx
from pydantic import BaseModel

import config
from analytics.lightning_client import LightningClient
from data_products import service as data_products_service

logger = logging.getLogger(__name__)

_REQUEST_TIMEOUT_SECONDS = 5.0

# Topics owned by Kafka Connect / Schema Registry / Flink internals — not part of
# the demonstration's data flow, so they are not counted as "Kafka topics".
_INTERNAL_TOPIC_PREFIXES = ("_", "my_connect_")
_CDC_TOPIC_PREFIX = "cdc."


class ResourceStage(BaseModel):
    """One card of the resources row."""

    stage: Literal["capture", "transport", "transform", "serve"]
    title: str
    # Headline number; None when the stage could not be probed.
    count: int | None = None
    noun: str
    detail: str
    available: bool = False


class DemoResources(BaseModel):
    stages: list[ResourceStage]


def _plural(n: int, singular: str, plural: str | None = None) -> str:
    return singular if n == 1 else (plural or f"{singular}s")


# --- Capture: Debezium (Kafka Connect REST) ---------------------------------


def _capture(settings: config.Settings) -> ResourceStage:
    stage = ResourceStage(stage="capture", title="Capture", noun="source connectors", detail="")
    url = f"{settings.DEBEZIUM_CONNECT_URL.rstrip('/')}/connectors"
    try:
        response = httpx.get(url, params={"expand": "status"}, timeout=_REQUEST_TIMEOUT_SECONDS)
        response.raise_for_status()
        connectors = response.json()
        if not isinstance(connectors, dict):
            raise ValueError("unexpected Kafka Connect payload")
    except (httpx.HTTPError, ValueError):
        logger.warning("resources: Kafka Connect lookup failed", exc_info=True)
        stage.detail = "Debezium Kafka Connect is not reachable"
        return stage

    running = sum(
        1
        for info in connectors.values()
        if ((info or {}).get("status") or {}).get("connector", {}).get("state") == "RUNNING"
    )
    stage.count = len(connectors)
    stage.available = True
    stage.detail = f"{running} of {len(connectors)} running — Postgres CDC via Debezium"
    return stage


# --- Transport: Kafka topics (Kafka REST v3) --------------------------------


def _kafka_rest_endpoint(settings: config.Settings) -> str | None:
    if settings.KAFKA_REST_ENDPOINT:
        return settings.KAFKA_REST_ENDPOINT.rstrip("/")
    bootstrap = settings.KAFKA_BOOTSTRAP_SERVERS
    if not bootstrap:
        return None
    # Same derivation as IaC/local/create_debezium_topics.sh: bootstrap host, port 443.
    host = bootstrap.split(",")[0].rsplit(":", 1)[0]
    return f"https://{host}:443"


def _transport(settings: config.Settings) -> ResourceStage:
    stage = ResourceStage(stage="transport", title="Transport", noun="Kafka topics", detail="")
    endpoint = _kafka_rest_endpoint(settings)
    if not (endpoint and settings.KAFKA_API_KEY and settings.KAFKA_API_SECRET):
        stage.detail = "Kafka credentials are not configured"
        return stage

    auth = (settings.KAFKA_API_KEY, settings.KAFKA_API_SECRET)
    try:
        cluster_id = settings.KAFKA_CLUSTER_ID
        if not cluster_id:
            clusters = httpx.get(f"{endpoint}/kafka/v3/clusters", auth=auth, timeout=_REQUEST_TIMEOUT_SECONDS)
            clusters.raise_for_status()
            cluster_id = clusters.json()["data"][0]["cluster_id"]
        response = httpx.get(
            f"{endpoint}/kafka/v3/clusters/{cluster_id}/topics", auth=auth, timeout=_REQUEST_TIMEOUT_SECONDS
        )
        response.raise_for_status()
        names = [t["topic_name"] for t in response.json().get("data", [])]
    except (httpx.HTTPError, ValueError, KeyError, IndexError):
        logger.warning("resources: Kafka REST topic lookup failed", exc_info=True)
        stage.detail = "Kafka REST API is not reachable"
        return stage

    topics = [n for n in names if not n.startswith(_INTERNAL_TOPIC_PREFIXES)]
    cdc = sum(1 for n in topics if n.startswith(_CDC_TOPIC_PREFIX))
    stage.count = len(topics)
    stage.available = True
    stage.detail = f"{cdc} raw CDC {_plural(cdc, 'topic')}, {len(topics) - cdc} derived"
    return stage


# --- Transform: Flink statements (via the Data Products providers) ----------


def _transform(_settings: config.Settings) -> ResourceStage:
    stage = ResourceStage(stage="transform", title="Transform", noun="Flink statements", detail="")
    phases: dict[str, str] = {}
    try:
        for product in data_products_service.list_products():
            status = data_products_service.get_status(product.id)
            if status is None:
                continue
            # Upstream imports repeat across products; key by node id to count once.
            for s in status.statements:
                phases[s.node_id] = s.phase
    except Exception:  # noqa: BLE001 — best-effort: never let this surface
        logger.warning("resources: Flink statement status lookup failed", exc_info=True)
        stage.detail = "Flink statement status is unavailable"
        return stage

    running = sum(1 for p in phases.values() if p == "RUNNING")
    if phases and running == 0 and all(p == "UNKNOWN" for p in phases.values()):
        stage.detail = "Flink statement status is unavailable"
        return stage
    stage.count = len(phases)
    stage.available = True
    stage.detail = f"{running} of {len(phases)} running on Confluent Cloud"
    return stage


# --- Serve: Lightning tables (RTCE) -----------------------------------------


def _serve(settings: config.Settings) -> ResourceStage:
    stage = ResourceStage(stage="serve", title="Serve", noun="Lightning tables", detail="")
    tables = [t.strip() for t in settings.RTCE_TABLES.split(",") if t.strip()]
    missing = LightningClient(settings)._missing_settings()
    if missing:
        stage.detail = "RTCE Lightning API is not configured"
        return stage
    stage.count = len(tables)
    stage.available = True
    stage.detail = ", ".join(tables) if tables else "No tables registered"
    return stage


_PROBES: tuple[Callable[[config.Settings], ResourceStage], ...] = (_capture, _transport, _transform, _serve)


def get_resources(settings: config.Settings | None = None) -> DemoResources:
    """Probe the four stages concurrently; always returns four cards in pipeline order."""
    s = settings if settings is not None else config.settings
    with ThreadPoolExecutor(max_workers=len(_PROBES)) as executor:
        stages = list(executor.map(lambda probe: probe(s), _PROBES))
    return DemoResources(stages=stages)
