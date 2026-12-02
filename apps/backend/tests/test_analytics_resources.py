"""Unit tests for the Analytics resources row (Capture / Transport / Transform / Serve)."""

from __future__ import annotations

from types import SimpleNamespace

import httpx

from analytics import resources
from data_products.models import DataProductSummary, NodeStatus, StatusResponse, StatusRollup

_SETTINGS = SimpleNamespace(
    DEBEZIUM_CONNECT_URL="http://localhost:8083/",
    KAFKA_BOOTSTRAP_SERVERS="pkc-abc.us-west-2.aws.confluent.cloud:9092",
    KAFKA_REST_ENDPOINT=None,
    KAFKA_CLUSTER_ID="lkc-xyz",
    KAFKA_API_KEY="k",
    KAFKA_API_SECRET="s",
    RTCE_TABLES="fct_c360_profile, fct_crm_summary",
    CLOUD_REGION="us-west-2",
    CLOUD_PROVIDER="aws",
    FLINK_ENV_ID="env-abc",
    CONFLUENT_GLOBAL_KEY="gk",
    CONFLUENT_GLOBAL_SECRET="gs",
)


def _stub_get(monkeypatch, handler):
    def fake_get(url, params=None, auth=None, timeout=None):
        resp = handler(url)
        resp.request = httpx.Request("GET", url)
        return resp

    monkeypatch.setattr(resources.httpx, "get", fake_get)


def test_capture_counts_connectors_and_running(monkeypatch):
    _stub_get(
        monkeypatch,
        lambda url: httpx.Response(
            200,
            json={
                "postgres-cdc": {"status": {"connector": {"state": "RUNNING"}}},
                "other": {"status": {"connector": {"state": "FAILED"}}},
            },
        ),
    )
    stage = resources._capture(_SETTINGS)
    assert (stage.count, stage.available) == (2, True)
    assert "1 of 2 running" in stage.detail


def test_capture_unreachable_is_unavailable(monkeypatch):
    def boom(url, params=None, auth=None, timeout=None):
        raise httpx.ConnectError("down")

    monkeypatch.setattr(resources.httpx, "get", boom)
    stage = resources._capture(_SETTINGS)
    assert stage.count is None and stage.available is False


def test_transport_excludes_internal_topics(monkeypatch):
    urls: list[str] = []

    def handler(url):
        urls.append(url)
        return httpx.Response(
            200,
            json={
                "data": [
                    {"topic_name": "cdc.public.customers"},
                    {"topic_name": "src_customers"},
                    {"topic_name": "_schemas"},
                    {"topic_name": "my_connect_configs"},
                ]
            },
        )

    _stub_get(monkeypatch, handler)
    stage = resources._transport(_SETTINGS)
    assert urls == ["https://pkc-abc.us-west-2.aws.confluent.cloud:443/kafka/v3/clusters/lkc-xyz/topics"]
    assert (stage.count, stage.available) == (2, True)
    assert stage.detail == "1 raw CDC topic, 1 derived"


def test_transport_without_credentials_is_unavailable():
    stage = resources._transport(SimpleNamespace(**{**vars(_SETTINGS), "KAFKA_API_KEY": None}))
    assert stage.count is None and stage.available is False


def test_transform_counts_distinct_statements(monkeypatch):
    def status(product_id):
        return StatusResponse(
            statements=[
                NodeStatus(node_id="a", phase="RUNNING", lagging=False),
                NodeStatus(node_id="b", phase="FAILED", lagging=False),
            ],
            rollup=StatusRollup(running=1, total=2, lagging=0),
        )

    monkeypatch.setattr(
        resources.data_products_service,
        "list_products",
        lambda: [
            DataProductSummary(id="p1", name="p1", description="", statement_count=2),
            DataProductSummary(id="p2", name="p2", description="", statement_count=2),
        ],
    )
    monkeypatch.setattr(resources.data_products_service, "get_status", status)
    stage = resources._transform(_SETTINGS)
    assert (stage.count, stage.available) == (2, True)
    assert stage.detail == "1 of 2 running on Confluent Cloud"


def test_transform_all_unknown_is_unavailable(monkeypatch):
    monkeypatch.setattr(
        resources.data_products_service,
        "list_products",
        lambda: [DataProductSummary(id="p1", name="p1", description="", statement_count=1)],
    )
    monkeypatch.setattr(
        resources.data_products_service,
        "get_status",
        lambda pid: StatusResponse(
            statements=[NodeStatus(node_id="a", phase="UNKNOWN", lagging=False)],
            rollup=StatusRollup(running=0, total=1, lagging=0),
        ),
    )
    stage = resources._transform(_SETTINGS)
    assert stage.count is None and stage.available is False


def test_serve_lists_configured_tables():
    stage = resources._serve(_SETTINGS)
    assert (stage.count, stage.available) == (2, True)
    assert stage.detail == "fct_c360_profile, fct_crm_summary"


def test_serve_unconfigured_is_unavailable():
    stage = resources._serve(SimpleNamespace(**{**vars(_SETTINGS), "CONFLUENT_GLOBAL_KEY": None}))
    assert stage.count is None and stage.available is False


def test_get_resources_returns_four_stages_in_order(monkeypatch):
    monkeypatch.setattr(
        resources,
        "_PROBES",
        tuple(
            (lambda name: lambda s: resources.ResourceStage(stage=name, title=name, noun="x", detail=""))(n)
            for n in ("capture", "transport", "transform", "serve")
        ),
    )
    result = resources.get_resources(_SETTINGS)
    assert [s.stage for s in result.stages] == ["capture", "transport", "transform", "serve"]
