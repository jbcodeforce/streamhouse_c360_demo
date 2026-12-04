"""Account lifecycle events and the transactional outbox (no DB / Schema Registry)."""

from __future__ import annotations

import io
import json
import struct
from datetime import date, datetime, timezone
from pathlib import Path
from unittest.mock import MagicMock, patch
from uuid import uuid4

import fastavro
import pytest

import outbox
from accounts import db_sink, events, service
from accounts.models import Account, AccountUpdate

SCHEMA_PATH = Path(__file__).parents[3] / "IaC" / "schemas" / "account.events-value.avsc"


def _account(**over) -> Account:
    now = datetime.now(tz=timezone.utc)
    base = dict(
        account_id=uuid4(), customer_id=uuid4(), account_number="ACC-1",
        account_type="CHECKING", currency="USD", balance=10.0, credit_limit=None,
        opened_date=date(2021, 1, 1), closed_date=None, status="ACTIVE",
        created_at=now, updated_at=now,
    )
    base.update(over)
    return Account(**base)


@pytest.fixture
def registered_schema():
    """Serialize against the real Terraform-owned schema, with a fake registry."""
    parsed = json.loads(SCHEMA_PATH.read_text())
    registered = MagicMock(schema_id=42)
    registered.schema.schema_str = json.dumps(parsed)
    client = MagicMock()
    client.get_latest_version.return_value = registered
    outbox._serializers.clear()
    with patch.object(outbox, "_client", return_value=client):
        yield client
    outbox._serializers.clear()


# ---- transitions ----------------------------------------------------------

@pytest.mark.parametrize("old,new", [
    ("ACTIVE", "FROZEN"), ("ACTIVE", "CLOSED"), ("FROZEN", "ACTIVE"), ("FROZEN", "CLOSED"),
    ("ACTIVE", "ACTIVE"), ("CLOSED", "CLOSED"),
])
def test_allowed_transitions(old, new):
    events.check_transition(old, new)


@pytest.mark.parametrize("old,new", [("CLOSED", "ACTIVE"), ("CLOSED", "FROZEN"), ("ACTIVE", "BOGUS")])
def test_rejected_transitions(old, new):
    with pytest.raises(events.InvalidTransition):
        events.check_transition(old, new)


# ---- named events ---------------------------------------------------------

def test_opened_event():
    acct = _account()
    e = events.opened(acct)
    assert e["event_type"] == "AccountOpened"
    assert e["account_id"] == str(acct.account_id)
    assert e["data"][0] == "c360.accounts.AccountOpened"


@pytest.mark.parametrize("new_status,name", [
    ("FROZEN", "AccountFrozen"), ("CLOSED", "AccountClosed"),
])
def test_status_change_raises_one_named_event(new_status, name):
    old = _account()
    new = old.model_copy(update={"status": new_status, "closed_date": date(2026, 1, 1)})
    assert [e["event_type"] for e in events.for_update(old, new)] == [name]


def test_reactivation():
    old = _account(status="FROZEN")
    new = old.model_copy(update={"status": "ACTIVE"})
    assert [e["event_type"] for e in events.for_update(old, new)] == ["AccountReactivated"]


def test_credit_limit_change_only():
    old = _account(credit_limit=100.0)
    new = old.model_copy(update={"credit_limit": 250.0})
    evs = events.for_update(old, new)
    assert [e["event_type"] for e in evs] == ["CreditLimitChanged"]


def test_unrelated_change_raises_nothing():
    old = _account()
    assert events.for_update(old, old.model_copy(update={"balance": 99.0})) == []


def test_close_and_limit_change_raise_two_events():
    old = _account(credit_limit=1.0)
    new = old.model_copy(update={"status": "CLOSED", "credit_limit": 2.0})
    assert [e["event_type"] for e in events.for_update(old, new)] == ["AccountClosed", "CreditLimitChanged"]


# ---- Avro serialization against the Terraform-owned schema ----------------

def _decode(payload: bytes) -> dict:
    assert payload[0:1] == b"\x00"
    assert struct.unpack(">I", payload[1:5])[0] == 42
    schema = fastavro.parse_schema(json.loads(SCHEMA_PATH.read_text()))
    return fastavro.schemaless_reader(io.BytesIO(payload[5:]), schema)


def test_every_event_serializes_with_the_registered_schema(registered_schema):
    old = _account(credit_limit=100.0)
    closed = old.model_copy(update={"status": "CLOSED", "closed_date": date(2026, 1, 1), "credit_limit": 5.0})
    frozen = old.model_copy(update={"status": "FROZEN"})
    reactivated = frozen.model_copy(update={"status": "ACTIVE"})
    all_events = (
        [events.opened(old)]
        + events.for_update(old, closed)
        + events.for_update(old, frozen)
        + events.for_update(frozen, reactivated)
    )
    assert {e["event_type"] for e in all_events} == {
        "AccountOpened", "AccountClosed", "CreditLimitChanged", "AccountFrozen", "AccountReactivated",
    }
    for e in all_events:
        decoded = _decode(outbox.serialize(outbox.subject_for("account"), e))
        assert decoded["event_type"] == e["event_type"]
        assert decoded["account_id"] == e["account_id"]


def test_schema_is_looked_up_once(registered_schema):
    e = events.opened(_account())
    outbox.serialize("account.events-value", e)
    outbox.serialize("account.events-value", e)
    registered_schema.get_latest_version.assert_called_once_with("account.events-value")


def test_enqueue_inserts_then_deletes_same_cursor(registered_schema):
    cur = MagicMock()
    e = events.opened(_account())
    outbox.enqueue(cur, "account", e["account_id"], e)
    insert, delete = cur.execute.call_args_list
    assert "INSERT INTO outbox_events" in insert.args[0]
    assert insert.args[1][1:4] == ("account", e["account_id"], "AccountOpened")
    assert "DELETE FROM outbox_events" in delete.args[0]


# ---- db_sink.update: atomic state + events --------------------------------

class _Cur:
    def __init__(self, current: Account, updated: Account):
        self.rows = [current.model_dump(), updated.model_dump()]
        self.sql: list[str] = []

    def execute(self, sql, params=None):
        self.sql.append(sql)

    def fetchone(self):
        return self.rows.pop(0)


def _patch_cursor(cur):
    ctx = MagicMock()
    ctx.__enter__.return_value = cur
    return patch.object(db_sink.db, "cursor", return_value=ctx)


def test_update_locks_row_and_enqueues_event():
    old = _account()
    new = old.model_copy(update={"status": "FROZEN"})
    cur = _Cur(old, new)
    with _patch_cursor(cur), patch.object(db_sink.outbox, "enqueue") as enq:
        result = db_sink.update(old.account_id, AccountUpdate(status="FROZEN"))
    assert result.status == "FROZEN"
    assert "FOR UPDATE" in cur.sql[0]
    assert enq.call_args.args[3]["event_type"] == "AccountFrozen"


def test_update_rejects_invalid_transition_before_writing():
    old = _account(status="CLOSED", closed_date=date(2025, 1, 1))
    cur = _Cur(old, old)
    with _patch_cursor(cur), patch.object(db_sink.outbox, "enqueue") as enq:
        with pytest.raises(events.InvalidTransition):
            db_sink.update(old.account_id, AccountUpdate(status="ACTIVE"))
    assert len(cur.sql) == 1  # only the SELECT ... FOR UPDATE
    enq.assert_not_called()


def test_update_missing_account_returns_none():
    cur = MagicMock()
    cur.fetchone.return_value = None
    with _patch_cursor(cur):
        assert db_sink.update(uuid4(), AccountUpdate(status="FROZEN")) is None


def test_outbox_can_be_disabled(monkeypatch):
    monkeypatch.setattr(db_sink.settings, "OUTBOX_ENABLED", False)
    with patch.object(db_sink.outbox, "enqueue") as enq:
        db_sink._enqueue(MagicMock(), uuid4(), [events.opened(_account())])
    enq.assert_not_called()


# ---- service: DELETE is a soft close --------------------------------------

def test_delete_closes_instead_of_deleting(monkeypatch):
    acct = _account()
    monkeypatch.setattr(service.db_sink, "get_by_id", lambda _id: acct)
    upd = MagicMock()
    monkeypatch.setattr(service.db_sink, "update", upd)
    hard = MagicMock()
    monkeypatch.setattr(service.db_sink, "delete_by_id", hard)
    assert service.delete_by_id(acct.account_id) is True
    assert upd.call_args.args[1].status == "CLOSED"
    hard.assert_not_called()


def test_delete_already_closed_is_idempotent(monkeypatch):
    acct = _account(status="CLOSED", closed_date=date(2025, 1, 1))
    monkeypatch.setattr(service.db_sink, "get_by_id", lambda _id: acct)
    upd = MagicMock()
    monkeypatch.setattr(service.db_sink, "update", upd)
    assert service.delete_by_id(acct.account_id) is True
    upd.assert_not_called()


def test_delete_unknown_account(monkeypatch):
    monkeypatch.setattr(service.db_sink, "get_by_id", lambda _id: None)
    assert service.delete_by_id(uuid4()) is False
