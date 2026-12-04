"""Account lifecycle: allowed state transitions and the domain events they raise.

Each transition is a named event (``AccountOpened``, ``AccountFrozen``,
``AccountReactivated``, ``AccountClosed``) and a credit-limit change raises
``CreditLimitChanged``. Events are written to the transactional outbox in the
same transaction as the state change (see :mod:`outbox`) and reach Kafka on the
``account.events`` topic, keyed by ``account_id``.

The Avro schema is owned by Terraform (``IaC/schemas/account.events-value.avsc``);
the dicts built here must match it.
"""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from uuid import uuid4

from accounts.models import Account

AGGREGATE_TYPE = "account"

ACTIVE = "ACTIVE"
FROZEN = "FROZEN"
CLOSED = "CLOSED"

# CLOSED is terminal; every other state may be closed.
_ALLOWED: dict[str, frozenset[str]] = {
    ACTIVE: frozenset({FROZEN, CLOSED}),
    FROZEN: frozenset({ACTIVE, CLOSED}),
    CLOSED: frozenset(),
}

_NS = "c360.accounts"


class InvalidTransition(ValueError):
    """The requested status change is not allowed by the account lifecycle."""


def check_transition(old: str, new: str) -> None:
    """Raise :class:`InvalidTransition` unless ``old -> new`` is allowed (same status is a no-op)."""
    if old == new:
        return
    if new not in _ALLOWED.get(old, frozenset()):
        raise InvalidTransition(f"Cannot move an account from {old} to {new}")


def _money(value: float | Decimal | None) -> Decimal | None:
    if value is None:
        return None
    return Decimal(str(value)).quantize(Decimal("0.01"))


def _event(event_type: str, account: Account, data: dict) -> dict:
    return {
        "event_id": str(uuid4()),
        "event_type": event_type,
        "account_id": str(account.account_id),
        "customer_id": str(account.customer_id),
        "occurred_at": datetime.now(tz=timezone.utc),
        "data": (f"{_NS}.{event_type}", data),
    }


def opened(account: Account) -> dict:
    return _event("AccountOpened", account, {
        "account_number": account.account_number,
        "account_type": account.account_type,
        "currency": account.currency,
        "opening_balance": _money(account.balance),
        "credit_limit": _money(account.credit_limit),
        "opened_date": account.opened_date,
    })


def for_update(old: Account, new: Account) -> list[dict]:
    """Events raised by the change from *old* to *new* (empty when nothing meaningful changed)."""
    events: list[dict] = []
    if old.status != new.status:
        if new.status == FROZEN:
            events.append(_event("AccountFrozen", new, {"previous_status": old.status}))
        elif new.status == ACTIVE:
            events.append(_event("AccountReactivated", new, {"previous_status": old.status}))
        elif new.status == CLOSED:
            events.append(_event("AccountClosed", new, {
                "previous_status": old.status,
                "closed_date": new.closed_date,
                "final_balance": _money(new.balance),
            }))
    if _money(old.credit_limit) != _money(new.credit_limit):
        events.append(_event("CreditLimitChanged", new, {
            "previous_credit_limit": _money(old.credit_limit),
            "new_credit_limit": _money(new.credit_limit),
        }))
    return events
