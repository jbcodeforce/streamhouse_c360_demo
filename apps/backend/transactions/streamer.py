"""Continuous live transaction generation running on a background thread.

One stream at a time per process. Each tick writes a single transaction
timestamped *now* (see ``service.generate(live=True)``); Postgres is the source
of truth and Debezium carries the rows to Kafka. ``start`` is idempotent while a
stream is running; ``stop`` is idempotent while none is.
"""

from __future__ import annotations

import logging
import threading
from datetime import datetime, timezone
from uuid import UUID

from config import settings
from transactions import service
from transactions.models import StreamStatus

logger = logging.getLogger("c360.transactions.streamer")

DEFAULT_INTERVAL_SECONDS = settings.TX_INTERVAL_SECONDS

_lock = threading.Lock()
_thread: threading.Thread | None = None
_stop_event: threading.Event | None = None
_state: dict = {}


def _reset_state(interval: float, customer_id: UUID | None) -> None:
    _state.update(
        interval_seconds=interval,
        customer_id=customer_id,
        started_at=datetime.now(tz=timezone.utc),
        generated=0,
        last_transaction_at=None,
        last_error=None,
    )


def _run(stop_event: threading.Event, interval: float, customer_id: UUID | None) -> None:
    while not stop_event.is_set():
        try:
            txns = service.generate(customer_id=customer_id, count=1, live=True)
            with _lock:
                _state["generated"] += len(txns)
                if txns:
                    _state["last_transaction_at"] = txns[-1].transacted_at
                _state["last_error"] = None
        except service.NoEligibleAccountsError:
            logger.warning("no active accounts available; stopping continuous generation")
            with _lock:
                _state["last_error"] = "No active accounts available"
            return
        except Exception:
            logger.exception("continuous transaction generation tick failed")
            with _lock:
                _state["last_error"] = "Failed to write transaction"
        stop_event.wait(interval)


def _running() -> bool:
    return _thread is not None and _thread.is_alive()


def status() -> StreamStatus:
    with _lock:
        return StreamStatus(running=_running(), **_state)


def start(
    customer_id: UUID | None = None, interval_seconds: float = DEFAULT_INTERVAL_SECONDS
) -> StreamStatus:
    """Start the stream (no-op, returning current status, if already running)."""
    global _thread, _stop_event
    with _lock:
        if not _running():
            _reset_state(interval_seconds, customer_id)
            _stop_event = threading.Event()
            _thread = threading.Thread(
                target=_run,
                args=(_stop_event, interval_seconds, customer_id),
                name="c360-transaction-stream",
                daemon=True,
            )
            _thread.start()
    return status()


def stop() -> StreamStatus:
    """Stop the stream and wait briefly for the worker to exit."""
    global _thread, _stop_event
    with _lock:
        thread, event = _thread, _stop_event
    if event is not None:
        event.set()
    if thread is not None:
        thread.join(timeout=5)
    with _lock:
        if not _running():
            _thread = _stop_event = None
    return status()
