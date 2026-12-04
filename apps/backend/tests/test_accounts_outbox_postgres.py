"""Outbox atomicity against a real Postgres — skipped when DATABASE_URL is unset."""

from __future__ import annotations

import json
import os
from pathlib import Path
from unittest.mock import MagicMock, patch
from uuid import uuid4

import pytest

pytestmark = pytest.mark.usefixtures("skip_without_postgres")

SCHEMA_PATH = Path(__file__).parents[3] / "IaC" / "schemas" / "account.events-value.avsc"


@pytest.fixture
def account():
    import db
    import outbox
    from accounts import db_sink
    from accounts.models import AccountCreate
    from customers import db_sink as cust

    db_sink.init_db()
    outbox.init_db()
    registered = MagicMock(schema_id=7)
    registered.schema.schema_str = SCHEMA_PATH.read_text()
    client = MagicMock()
    client.get_latest_version.return_value = registered
    outbox._serializers.clear()
    customer_id = cust.list_all()[0].customer_id
    with patch.object(outbox, "_client", return_value=client):
        created = db_sink.create(AccountCreate(
            customer_id=customer_id, account_number=f"ACC-{os.urandom(4).hex()}", account_type="CHECKING",
        ))
        yield created
    with db.cursor(commit=True) as cur:
        cur.execute("DELETE FROM accounts WHERE account_id = %s", (str(created.account_id),))
    outbox._serializers.clear()


def test_outbox_table_stays_empty(account):
    import db
    from accounts import db_sink
    from accounts.models import AccountUpdate

    assert db_sink.update(account.account_id, AccountUpdate(status="FROZEN")).status == "FROZEN"
    with db.cursor(dict_rows=True) as cur:
        cur.execute("SELECT count(*) AS n FROM outbox_events")
        assert cur.fetchone()["n"] == 0


def test_failed_event_rolls_back_the_state_change(account):
    from accounts import db_sink
    from accounts.models import AccountUpdate

    with patch.object(db_sink.outbox, "enqueue", side_effect=RuntimeError("schema missing")):
        with pytest.raises(RuntimeError):
            db_sink.update(account.account_id, AccountUpdate(status="CLOSED"))
    assert db_sink.get_by_id(account.account_id).status == "ACTIVE"


def test_closed_account_cannot_reopen(account):
    from accounts import db_sink
    from accounts.events import InvalidTransition
    from accounts.models import AccountUpdate

    db_sink.update(account.account_id, AccountUpdate(status="CLOSED"))
    with pytest.raises(InvalidTransition):
        db_sink.update(account.account_id, AccountUpdate(status="ACTIVE"))


def test_close_via_service_keeps_the_row(account):
    from accounts import service

    assert service.delete_by_id(account.account_id) is True
    assert service.get_by_id(account.account_id).status == "CLOSED"
