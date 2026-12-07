"""Transactions API tests against a bare app (no lifespan/DB/Kafka)."""

from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.transaction_resource import router
from transactions import service
from transactions.models import Transaction


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(router, prefix="/api/v1")
    return TestClient(app)


def _txn(**over) -> Transaction:
    now = datetime.now(tz=timezone.utc)
    base = dict(
        transaction_id=uuid4(), account_id=uuid4(), customer_id=uuid4(),
        transaction_type="CREDIT", amount=10.0, currency="USD", status="COMPLETED",
        transacted_at=now, posted_at=None, created_at=now,
    )
    base.update(over)
    return Transaction(**base)


def test_list(client, monkeypatch):
    monkeypatch.setattr(service, "list_all", lambda: [_txn()])
    resp = client.get("/api/v1/transactions")
    assert resp.status_code == 200
    assert len(resp.json()) == 1


def test_list_page_passes_limit_and_offset(client, monkeypatch):
    seen = {}

    def fake_page(limit, offset=0):
        seen.update(limit=limit, offset=offset)
        return [_txn()]

    monkeypatch.setattr(service, "list_page", fake_page)
    resp = client.get("/api/v1/transactions?limit=100&offset=200")
    assert resp.status_code == 200
    assert seen == {"limit": 100, "offset": 200}


def test_list_rejects_out_of_range_limit(client):
    assert client.get("/api/v1/transactions?limit=0").status_code == 422
    assert client.get("/api/v1/transactions?limit=501").status_code == 422
    assert client.get("/api/v1/transactions?limit=10&offset=-1").status_code == 422


def test_count(client, monkeypatch):
    monkeypatch.setattr(service, "count", lambda: 1234)
    resp = client.get("/api/v1/transactions/count")
    assert resp.status_code == 200
    assert resp.json() == 1234


def test_create_returns_201(client, monkeypatch):
    txn = _txn()
    monkeypatch.setattr(service, "create", lambda data: txn)
    resp = client.post("/api/v1/transactions", json={
        "account_id": str(txn.account_id), "customer_id": str(txn.customer_id),
        "transaction_type": "CREDIT", "amount": 10.0,
    })
    assert resp.status_code == 201
    assert resp.json()["transaction_type"] == "CREDIT"


def test_get_404(client, monkeypatch):
    monkeypatch.setattr(service, "get_by_id", lambda _id: None)
    resp = client.get(f"/api/v1/transactions/{uuid4()}")
    assert resp.status_code == 404
