"""Continuous transaction generation: streamer lifecycle and /transactions/stream API."""

from __future__ import annotations

import random
import time
from datetime import datetime, timezone
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.transaction_resource import router
from transactions import generator, service, streamer
from tests.test_transactions_generate import _account

NOW = datetime(2026, 10, 22, 12, 0, 30, tzinfo=timezone.utc)


def _wait_for(predicate, timeout=3.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return True
        time.sleep(0.01)
    return False


@pytest.fixture(autouse=True)
def _clean_streamer():
    streamer.stop()
    yield
    streamer.stop()


def test_live_generation_starts_now_instead_of_seven_days_back():
    txns = generator.generate([_account()], count=2, now=NOW, rng=random.Random(1), live=True)
    assert txns[0].transacted_at == NOW.replace(microsecond=0)


def test_start_writes_transactions_until_stopped(monkeypatch):
    calls = []

    def fake(customer_id=None, count=None, live=False):
        calls.append((customer_id, count, live))
        return generator.generate([_account()], count=1, now=NOW, live=True)

    monkeypatch.setattr(service, "generate", fake)
    assert streamer.status().running is False

    cid = uuid4()
    assert streamer.start(customer_id=cid, interval_seconds=0.01).running is True
    assert _wait_for(lambda: streamer.status().generated >= 3)

    stopped = streamer.stop()
    assert stopped.running is False
    assert stopped.generated >= 3
    assert stopped.last_transaction_at is not None
    assert calls[0] == (cid, 1, True)

    n = len(calls)
    time.sleep(0.05)
    assert len(calls) == n  # no more ticks after stop


def test_start_is_idempotent_and_stop_without_start_is_safe(monkeypatch):
    monkeypatch.setattr(service, "generate", lambda **kw: [])
    assert streamer.stop().running is False
    streamer.start(interval_seconds=0.01)
    first = streamer._thread
    streamer.start(interval_seconds=0.01)
    assert streamer._thread is first


def test_stream_stops_itself_without_eligible_accounts(monkeypatch):
    def boom(**kw):
        raise generator.NoEligibleAccountsError("none")

    monkeypatch.setattr(service, "generate", boom)
    streamer.start(interval_seconds=0.01)
    assert _wait_for(lambda: not streamer.status().running)
    assert streamer.status().last_error == "No active accounts available"


def test_stream_survives_a_failed_tick(monkeypatch):
    attempts = []

    def flaky(**kw):
        attempts.append(1)
        if len(attempts) == 1:
            raise RuntimeError("db down")
        return generator.generate([_account()], count=1, now=NOW, live=True)

    monkeypatch.setattr(service, "generate", flaky)
    streamer.start(interval_seconds=0.01)
    assert _wait_for(lambda: streamer.status().generated >= 1)
    assert streamer.status().running is True
    assert streamer.status().last_error is None  # cleared by the successful tick


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")
    return TestClient(app)


def test_api_start_status_stop(client, monkeypatch):
    monkeypatch.setattr(service, "generate", lambda **kw: [])
    assert client.get("/api/v1/transactions/stream").json()["running"] is False

    resp = client.post("/api/v1/transactions/stream/start?interval_seconds=0.5")
    assert resp.status_code == 200
    assert resp.json()["running"] is True
    assert resp.json()["interval_seconds"] == 0.5
    assert client.get("/api/v1/transactions/stream").json()["running"] is True

    resp = client.post("/api/v1/transactions/stream/stop")
    assert resp.status_code == 200
    assert resp.json()["running"] is False


@pytest.mark.parametrize("query", ["interval_seconds=0", "interval_seconds=61", "customer_id=nope"])
def test_api_start_rejects_invalid_params(client, query):
    assert client.post(f"/api/v1/transactions/stream/start?{query}").status_code == 422
    assert streamer.status().running is False
