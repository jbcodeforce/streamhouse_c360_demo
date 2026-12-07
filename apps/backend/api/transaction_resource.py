"""FastAPI router for the /transactions endpoints (create + read only)."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, HTTPException, Query

from transactions import service, streamer
from transactions.models import StreamStatus, Transaction, TransactionCreate

router = APIRouter(prefix="/transactions", tags=["transactions"])


@router.post("/generate", response_model=list[Transaction], status_code=201)
def generate_transactions(
    customer_id: UUID | None = None,
    count: int | None = Query(default=None, ge=1, le=500),
) -> list[Transaction]:
    try:
        return service.generate(customer_id=customer_id, count=count)
    except service.NoEligibleAccountsError:
        raise HTTPException(status_code=409, detail="No active accounts available")


# Declared before "/{transaction_id}" so "stream" is not parsed as an id.
@router.get("/stream", response_model=StreamStatus)
def stream_status() -> StreamStatus:
    return streamer.status()


@router.post("/stream/start", response_model=StreamStatus)
def start_stream(
    customer_id: UUID | None = None,
    interval_seconds: float = Query(default=streamer.DEFAULT_INTERVAL_SECONDS, ge=0.1, le=60),
) -> StreamStatus:
    """Start continuously writing live transactions (no-op if already running)."""
    return streamer.start(customer_id=customer_id, interval_seconds=interval_seconds)


@router.post("/stream/stop", response_model=StreamStatus)
def stop_stream() -> StreamStatus:
    """Stop the continuous generator (no-op if not running)."""
    return streamer.stop()


@router.post("", response_model=Transaction, status_code=201)
def create_transaction(data: TransactionCreate) -> Transaction:
    return service.create(data)


# Declared before "/{transaction_id}" so "count" is not parsed as an id.
@router.get("/count", response_model=int)
def count_transactions() -> int:
    return service.count()


@router.get("", response_model=list[Transaction], status_code=200)
def list_transactions(
    limit: int | None = Query(default=None, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> list[Transaction]:
    """All transactions, or one newest-first page when ``limit`` is given."""
    if limit is None:
        return service.list_all()
    return service.list_page(limit, offset)


@router.get("/{transaction_id}", response_model=Transaction, status_code=200)
def get_transaction(transaction_id: UUID) -> Transaction:
    transaction = service.get_by_id(transaction_id)
    if transaction is None:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return transaction
