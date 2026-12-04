# Account lifecycle events (transactional outbox)

Table CDC (`cdc.public.accounts`) tells consumers that a row changed. It does not say why. The account lifecycle uses the **transactional outbox pattern** to publish named domain events as well, so consumers get the business intent without diffing before/after images.

## Flow

```mermaid
sequenceDiagram
    participant API as FastAPI
    participant PG as PostgreSQL
    participant DBZ as Debezium (postgres-outbox)
    participant K as account.events
    API->>PG: BEGIN
    API->>PG: SELECT ... FROM accounts FOR UPDATE
    API->>PG: UPDATE accounts / INSERT outbox_events (Avro) / DELETE outbox_events
    API->>PG: COMMIT
    PG-->>DBZ: WAL (INSERT into outbox_events)
    DBZ->>K: EventRouter: key=account_id, value=Avro payload
```

The state change and the event commit in one transaction, so they cannot diverge. The backend still never produces to Kafka. Debezium reads the insert from the WAL, so the outbox row is deleted in the same transaction and the table stays empty.

## Lifecycle

| From | To | Event |
|------|----|-------|
| (new) | `ACTIVE` | `AccountOpened` |
| `ACTIVE` | `FROZEN` | `AccountFrozen` |
| `FROZEN` | `ACTIVE` | `AccountReactivated` |
| `ACTIVE`, `FROZEN` | `CLOSED` | `AccountClosed` |
| any (credit limit changes) | | `CreditLimitChanged` |

<figure markdown='span'>
![](./diagrams/app/account.drawio.png)
</figure>

`CLOSED` is terminal. A disallowed change returns HTTP 409. `DELETE /accounts/{id}` is a soft delete: it moves the account to `CLOSED` (stamping `closed_date`) and keeps the row, so `AccountClosed` is raised and cards and transactions keep their foreign key. Closing an already closed account is a no-op.

## Contract

| Item | Value |
|------|-------|
| Topic | `account.events` (`<aggregate_type>.events`), created by Debezium |
| Key | `account_id` (string), so all events of one account stay ordered in a partition |
| Value | Avro in the Confluent wire format, subject `account.events-value` |
| Header | `event_type` (e.g. `AccountClosed`), plus `id` (the event id, for de-duplication) |
| Schema | [`IaC/schemas/account.events-value.avsc`](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/IaC/schemas/account.events-value.avsc): an `AccountEvent` envelope whose `data` is a union with one record per event |

The schema is owned by Terraform ([`IaC/schemas`](https://github.com/jbcodeforce/streamhouse_c360_demo/tree/main/IaC/schemas), `BACKWARD` compatibility). The backend does not register it: it loads the latest version at first use and fails the transaction if the subject is missing. Change the schema by editing the `.avsc` and applying `IaC/schemas`, then restart the backend.

## Components

| Piece | Where |
|-------|-------|
| Outbox table and writer | `apps/backend/outbox.py` (`outbox_events`, publication `c360_outbox_publication`) |
| Events and transition rules | `apps/backend/accounts/events.py` |
| Atomic write | `accounts/db_sink.py` (`create`, `update`) |
| Connector `postgres-outbox` | `IaC/local/start_debezium.sh`, `IaC/local/debezium/register_connector.sh` |
| Schema registration | `IaC/schemas` |

The `postgres-outbox` connector uses its own publication and slot (`debezium_outbox_slot`) because it needs a different value converter than the table CDC connector: `BinaryDataConverter` delegating to the Confluent `AvroConverter`, which passes the already encoded Avro payload through unchanged.

## Run it


1. Register the schema (needs IaC/ccloud applied)
```bash
cd IaC/schemas && terraform init && terraform apply
```

2. Create the outbox table and publication, then start both connectors
```
cd apps/backend && uv run python bootstrap.py
cd IaC/local && ./start_debezium.sh
# or to reset the connectors
./start_debezium.sh --reset
```
1. Verify the connector is configured:
```sh
curl -X GET http://localhost:8083/connectors/postgres-outbox | jq .
```

Set `OUTBOX_ENABLED=false` to run the backend without Schema Registry; no events are written.

## Demonstrate it

* Start the application with: `./scripts/run_dev.sh`
* Go to one customer and edit the account
    ![](./images/app/update_account.png)

* The Debezium has propagated two messages: one in the account.events
    ![](./images/app/outbox_acc_evt.png)

    one in the cdc.public.accounts:

    ![](./images/app/outbox_cdc_accounts.png)

