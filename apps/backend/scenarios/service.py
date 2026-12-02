"""Orchestration layer for CEP scenario execution.

Builds the scripted transaction sequence and writes it to Postgres; the
Debezium CDC connector publishes the rows to Kafka.
"""

from __future__ import annotations

from scenarios import registry, runner
from scenarios.models import ScenarioResult
from transactions import service as transactions_service

__all__ = ["UnknownScenarioError"]


class UnknownScenarioError(ValueError):
    """Raised when the requested scenario_id is not in the registry."""


def run(scenario_id: str) -> ScenarioResult:
    """Inject a scripted transaction sequence and return the result.

    The sequence starts at the last stored transaction timestamp + 5s (never
    earlier than now), through the same write path as generated transactions.

    Raises:
        UnknownScenarioError: scenario_id not found in the registry.
    """
    defn = registry.SCENARIOS.get(scenario_id)
    if defn is None:
        raise UnknownScenarioError(scenario_id)

    txns = transactions_service.write_batch(
        lambda start: runner.build_transactions(defn, now=start), live=True
    )

    return ScenarioResult(
        scenario_id=defn.scenario_id,
        pattern=defn.pattern,
        label=defn.label,
        triggered_at=min(t.transacted_at for t in txns),
        transactions=txns,
    )


def list_scenarios() -> list:
    """Return all registered scenario definitions."""
    return list(registry.SCENARIOS.values())
