"""Dispatch layer for transaction operations (PostgreSQL store, create-only).

Postgres is the source of truth; changes reach Kafka through the Debezium CDC
connector, so this layer never produces to Kafka itself.

Generated transactions (random batches and CEP scenarios) share one write path,
:func:`write_batch`, which starts every batch just after the last transaction
timestamp already stored (the *watermark*). Flink's event-time watermark only
moves forward, so new rows must never be older than what was already emitted.
"""

from __future__ import annotations

import threading
from datetime import datetime, timedelta, timezone
from typing import Callable
from uuid import UUID

from accounts import service as accounts_service
from cards import service as cards_service
from transactions import db_sink, generator
from transactions.generator import NoEligibleAccountsError
from transactions.models import Transaction, TransactionCreate

__all__ = ["NoEligibleAccountsError"]

WATERMARK_GAP = timedelta(seconds=5)

# Serialises "read watermark -> build -> insert" so concurrent writers (the live
# streamer thread, API requests, scenarios) cannot interleave timestamps.
_write_lock = threading.Lock()


def next_start(live: bool = False, now: datetime | None = None) -> datetime:
    """Timestamp at which the next generated batch should start.

    ``last transacted_at + 5s``. With no transactions yet, the batch starts at
    *now* when *live*, else seven days back. With *live*, the start is never
    earlier than *now*, so streamed rows stay real-time.
    """
    now = now or datetime.now(tz=timezone.utc)
    last = db_sink.last_transacted_at()
    if last is None:
        return now if live else now - generator.START_OFFSET
    start = last + WATERMARK_GAP
    return max(start, now) if live else start


def write_batch(
    build: Callable[[datetime], list[Transaction] | list[TransactionCreate]],
    live: bool = False,
) -> list[Transaction]:
    """Build a batch from the next start timestamp and insert it atomically.

    *build* receives the start timestamp and returns ``Transaction`` rows (already
    materialised) or ``TransactionCreate`` rows (materialised here).
    """
    with _write_lock:
        items = build(next_start(live=live))
        txns = [t if isinstance(t, Transaction) else Transaction.from_create(t) for t in items]
        db_sink.create_many(txns)
    return txns


def generate(
    customer_id: UUID | None = None, count: int | None = None, live: bool = False
) -> list[Transaction]:
    """Create a batch of transactions on existing cards and accounts.

    With *customer_id*, only that customer's accounts (and their cards) are used.
    *count* defaults to the generator's ``DEFAULT_COUNT``. The batch continues
    from the last stored transaction timestamp (+5s); with *live*, it is never
    earlier than now.

    Raises :class:`NoEligibleAccountsError` when no account can be used.
    """
    accounts = accounts_service.list_all()
    cards = cards_service.list_all()
    if customer_id is not None:
        accounts = [a for a in accounts if a.customer_id == customer_id]
        account_ids = {a.account_id for a in accounts}
        cards = [c for c in cards if c.account_id in account_ids]
    kwargs = {} if count is None else {"count": count}
    return write_batch(
        lambda start: generator.generate(accounts, cards, start=start, **kwargs), live=live
    )


def create(data: TransactionCreate) -> Transaction:
    return db_sink.create(data)


def get_by_id(transaction_id: UUID) -> Transaction | None:
    return db_sink.get_by_id(transaction_id)


def list_all() -> list[Transaction]:
    return db_sink.list_all()


def list_page(limit: int, offset: int = 0) -> list[Transaction]:
    return db_sink.list_page(limit, offset)


def count() -> int:
    return db_sink.count()
