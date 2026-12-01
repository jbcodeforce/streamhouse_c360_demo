# dbt tests for `pipelines/` — plan

## Overview

Add data-quality tests to the dbt (dbt-confluent, Flink SQL) project in [`pipelines/`](pipelines/). Two kinds, both run with `dbt test`:

1. **Generic tests** declared in the existing per-model `.yml` files (`data_tests:` key, as already used in [`pipelines/seeds/seeds.yml`](pipelines/seeds/seeds.yml)).
2. **Singular SQL tests** in [`pipelines/tests/`](pipelines/tests/) (already `test-paths: ["tests"]` in [`pipelines/dbt_project.yml`](pipelines/dbt_project.yml); dir currently holds only `.gitkeep`).

Tests execute against the live deployed tables on Confluent Cloud as Flink snapshot (bounded) queries. A singular test is a SELECT that returns the *failing* rows; zero rows = pass. Nothing in the repo has `dbt test` today.

Non-goals: offline/pytest structural tests, unit tests with mocked inputs, CI wiring.

Caveat: the Confluent doc (Step 6 "test the pipeline") could not be fetched here. The first sub-task must verify how dbt-confluent runs tests (snapshot mode, supported SQL, `ref()` of streaming/materialized tables, changelog/upsert handling) and adjust later sub-tasks accordingly.

## Sub-tasks

### 1. Validate the test mechanism with one pilot test
- **Intent**: Confirm that `dbt test` works against this adapter/tables before writing many tests.
- **Expected Outcomes**: One singular test passes (and one deliberately-failing variant fails) via `dbt test --select <name>`; findings noted at the bottom of this file (adapter behavior, required env vars, any Flink SQL limits such as `COUNT(DISTINCT)`/`EXCEPT` support, how upsert tables are read).
- **Todo List**:
  1. Read the Confluent dbt doc (Step 6) and the dbt-confluent adapter docs/source (`uv run` env in `pipelines/`).
  2. Write pilot `pipelines/tests/assert_src_transactions_no_cancelled.sql` selecting rows from `{{ ref('src_transactions') }}` where `status = 'CANCELLED'`.
  3. Run `dbt test --select assert_src_transactions_no_cancelled` with env from `scripts/set_env_from_tf.sh`.
  4. Record learnings in this plan.
- **Relevant Context**: [`pipelines/models/c360/sources/src_transactions.sql`](pipelines/models/c360/sources/src_transactions.sql), `docs/flink_deployment.md` (profile/env vars), `docs/fit_for_purpose.md` (snapshot mode `sql.snapshot.mode = 'now'`).
- **Status**: `[x] done`

### 2. Generic tests in model schema files
- **Intent**: Cheap, declarative coverage of keys and nullability.
- **Expected Outcomes**: `unique` + `not_null` on each model's primary key (columns already marked `primary_key` in the `.yml` constraints); `accepted_values` where domains are known (e.g. `fct_crm_by_gender.gender`, `src_accounts.status`, `src_transactions.status`) only if values are verified from SQL/data.
- **Todo List**:
  1. For each of the 19 models, add `data_tests: [unique, not_null]` on its PK column (append-only CEP models `fct_fraud_probe`, `fct_smb_spike`, `fct_merchant_streak` have no PK: skip or use `not_null` on key columns only).
  2. `fct_hourly_tx_metrics`: composite uniqueness on `account_id, window_start, window_end` (needs `dbt_utils.unique_combination_of_columns` → requires `packages.yml`; otherwise do it as a singular test in sub-task 3).
  3. Run `dbt test` and fix failures that are test mistakes; report real data failures.
- **Relevant Context**: all `pipelines/models/**/*.yml` (e.g. [`dim_customers.yml`](pipelines/models/crm/dimensions/dim_customers.yml)), PK table from model inventory: src_transactions/transaction_id, src_accounts/account_id, src_customers/customer_id, src_cards/card_id, dim_transactions/transaction_id, dim_account_tx_agg/account_id, dim_tx_x_account/customer_id, dim_customers/customer_id, fct_c360_profile/customer_id, fct_crm_summary/qscope, fct_crm_by_{country,gender,generation,segment}.
- **Status**: `[x] done`

### 3. Singular tests: source filters
- **Intent**: Verify the filtering logic declared in the source models.
- **Expected Outcomes**: Tests return zero rows when filters hold.
- **Todo List** (one `.sql` file per assertion in `pipelines/tests/`, `assert_<model>_<rule>.sql`):
  1. `src_transactions`: no `status = 'CANCELLED'`; no NULL `merchant_state` / `merchant_zip`.
  2. `src_accounts`: no `status = 'SUSPENDED'`.
  3. `src_cards`: no NULL `account_id`.
  4. `fct_hourly_tx_metrics`: `window_end > window_start`, and composite key unique (if not covered in sub-task 2).
- **Relevant Context**: [`src_accounts.yml`](pipelines/models/crm/sources/src_accounts.yml), `src_cards.sql`, `fct_hourly_tx_metrics.sql`.
- **Status**: `[x] done`

### 4. Singular tests: reconciliation of aggregates
- **Intent**: Ensure downstream rollups agree with their upstream dimension.
- **Expected Outcomes**: Tests return rows only on mismatch.
- **Todo List**:
  1. `fct_crm_by_{country,gender,generation,segment}`: `SUM(customer_count)` equals `COUNT(DISTINCT customer_id)` of `dim_customers` (watch the COALESCE-to-default behavior in those models).
  2. `fct_crm_by_segment`: `SUM(account_balance)` equals `SUM(account_balance)` of `dim_customers`.
  3. `fct_crm_summary`: `total_customers` equals `COUNT(DISTINCT customer_id)` from `fct_c360_profile`; `complete + missing_email + missing_phone` sanity bounds if valid.
  4. Consider tolerance/eventual consistency: streaming tables may lag, so decide (with the user) between strict equality and a small tolerance.
- **Relevant Context**: [`fct_crm_by_segment.sql`](pipelines/models/crm/facts/fct_crm_by_segment.sql), [`fct_crm_summary.sql`](pipelines/models/c360/facts/fct_crm_summary.sql), `dim_customers.sql`.
- **Status**: `[x] done`

### 5. Singular tests: CEP / fraud outputs (optional, data-dependent)
- **Intent**: Light sanity checks on pattern-match outputs.
- **Expected Outcomes**: Tests return zero rows; pass trivially on empty tables.
- **Todo List**:
  1. Read `fct_fraud_probe.sql`, `fct_smb_spike.sql`, `fct_merchant_streak.sql` to get output columns.
  2. Assert thresholds hold per row (e.g. probe micro-charge ≤ 10 and large charges ≥ 500; streak count ≥ 3).
- **Relevant Context**: `pipelines/models/fraud/facts/*.sql`, `pipelines/models/c360/facts/fct_merchant_streak.sql`.
- **Status**: `[x] done`

### 6. Document how to run
- **Intent**: Make tests discoverable.
- **Expected Outcomes**: Short "Testing" section with env setup and `dbt test` / `--select` examples.
- **Todo List**: Add section to `docs/flink_deployment.md` (where `dbt run` is documented); mention that tests need deployed, populated tables.
- **Relevant Context**: `docs/flink_deployment.md`, `scripts/set_env_from_tf.sh`.
- **Status**: `[x] done`

## Decisions (confirmed)
- Built-in generic tests + singular SQL only; no `dbt_utils`/`packages.yml` (composite key on `fct_hourly_tx_metrics` is a singular test).
- Reconciliation uses strict equality.
- Cloud tables are deployed and populated; `dbt test` can be run during implementation.

## Implementation notes
- `dbt test` runs each test as a Flink statement using the profile `execution_mode` (`streaming_query`); the adapter wraps the query so an empty result still yields one row. About 10 s per test.
- `unique` was NOT applied to `src_transactions`, `src_transactions_v2`, `src_accounts`: they are append/changelog streams holding duplicate CDC events (11 duplicated keys observed). `not_null` is applied instead.
- Flink SQL does not accept `timestamp - timestamp > INTERVAL`; use `TIMESTAMPDIFF`.
- The `fct_crm_by_*` count columns differ per model (`country_count`, `gender_count`, `generation_count`, `customer_count`).
- Final run: `dbt test` PASS=44, ERROR=0.
