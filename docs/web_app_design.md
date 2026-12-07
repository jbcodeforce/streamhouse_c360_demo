# Web App and Backend Design

!!! info "Version"
    **Last updated:** 2026-12-02

This note presents the backend design and implementation, as well as other tools to support the demonstration. It covers code maintenance and explains some integrations with Confluent Cloud Streamhouse capabilities.

## Requirements addressed
 
* [x] Web App to present customers page and be able to add new customer, read the detail of one customer, update one, or delete one
* [x] Pages for accounts CRUD operations
* [x] Pages for transactions CR operations
* [x] Pages and backend to manage cards CRUD defined within an account
* [x] Local persistence with Postgresql database running in container
* [x] Change events published to Kafka by Debezium CDC running locally, or as managed confluent cloud connector.
* [x] TDD for backend and frontend
* [x] Run snapshot queries from UI to backend to Confluent cloud on top of fact tables
* [x] Execute lightning query from a backend and display result to Frontend
* [x] Chat interface to demonstrate querying business data using Real-time context engine.
* [x] Persist chat conversation into Kafka topics (opt-in with `CHAT_PRODUCE_CONVERSATIONS`)
* [x] Generate transaction traffic from the UI: batch of random transactions, per-customer batch, or a continuous stream
* [x] Trigger Flink complex event processing (CEP) scenarios from the UI
* [x] Data product lineage graph with live statement status, metrics and month-to-date Flink cost
* [x] Streamhouse resources row (Capture, Transport, Transform, Serve) at the top of the Analytics page
* [x] Link to the local Grafana monitoring dashboard from the left navigation

## Design

The solution architecture looks like in the figure below:

![](./diagrams/app/stream-cut1-local-arch.drawio.png)

The frontend is a classic single-page app over a REST backend.

![](./diagrams/app/web_app_flow.drawio.png)

The backend is organized in different layers to facilitate testing and enforce a clear separation of concerns. The structure mimics a microservice implementation, which means it will be straightforward to separate the customer, account, transactions, analytics, and chat modules into separate code repositories and package them as 12-factor applications.

### Frontend ↔ backend integration

The frontend (`apps/frontend`, React 19 + Vite + React Router) never calls `fetch` directly from a page. It is layered so the HTTP concern lives in one place:

* `src/config.ts` — resolves the environment-driven URLs once: `API_BASE_URL` (`VITE_API_BASE_URL ?? http://localhost:8000/api/v1`) and `GRAFANA_URL` (`VITE_GRAFANA_URL ?? http://localhost:3002`).
* `src/api/client.ts` — a thin `request<T>()` wrapper around `fetch` that sets JSON headers, unwraps `204 No Content`, and turns non-2xx responses into a typed `ApiError` (reading FastAPI's `{ "detail": ... }` body).
* `src/api/{customers,accounts,transactions,cards,analytics,dataProducts,chat,scenarios}.ts` — one module per domain, exposing typed CRUD functions (`listAccounts`, `getAccount`, `createAccount`, …) that map 1:1 to the REST endpoints.
* `src/types/*` — TypeScript interfaces mirroring the backend Pydantic models, so the request/response contract is checked at compile time.
* `src/pages/*` and `src/components/*` — views call only the `api/` functions; they never know the base URL or status-code handling.

#### Pages and navigation

Routes are declared in `src/App.tsx` under a shared `AppLayout` (header + `Sidebar`):

| Route | Page | Purpose |
|---|---|---|
| `/` | `HomePage` | Demonstration overview: Capture / Transport / Transform / Serve & Govern |
| `/customers`, `/customers/new`, `/customers/:id[/edit]` | `CustomersPage`, `CustomerFormPage`, `CustomerDetailPage` | Customer CRUD |
| `/accounts/new`, `/accounts/:id[/edit]`, `/customers/:customerId/account` | `AccountFormPage`, `AccountDetailPage` | Account CRUD, and cards defined within an account |
| `/transactions`, `/transactions/new`, `/transactions/:id` | `TransactionsPage`, `TransactionFormPage`, `TransactionDetailPage` | Transaction create / read |
| `/transactions/generated` | `GeneratedTransactionsPage` | Result of a batch generated from the Scenarios page |
| `/data-products`, `/data-products/:id` | `DataProductsPage`, `StatementGraphPage` | Data product list and Flink statement lineage graph |
| `/analytics` | `AnalyticsPage` | Resources row, snapshot/Lightning customer lookups, CRM dashboard |
| `/scenarios` (`/cep` redirects here) | `ScenariosPage` | Transaction generation and CEP scenarios |
| `/chat` | `ChatPage` | Assistant using the Real-Time Context Engine |

The `Sidebar` lists Home, Customers, Transactions, Data Products, Analytics, Scenarios and Assistant. Its footer holds external links: **Grafana Dashboard** (`GRAFANA_URL`, opens in a new tab; it only answers while the local monitoring stack runs, see [Monitoring](monitoring.md)), **Demonstration Script** and **GitHub Repo**.

On the backend side, `main.py` mounts every domain router under `/api/v1` and enables CORS for the Vite dev origin (`http://localhost:5173`). The browser's
`VITE_API_BASE_URL` and the backend's CORS allow-list are the two ends of the same contract.

### Backend design pattern (models · DAO · service · inventory)

Each domain — **customers**, **accounts**, **cards**, **transactions**, **analytics**, **chat**, **data products**, **scenarios** — is a similar vertical slice of small modules. Routing and HTTP stay thin; persistence and seeding are each isolated behind their own module:

| Layer | Module | Responsibility |
|-------|--------|----------------|
| **API** | `api/<domain>_resource.py` | FastAPI router. Validates input via the models, maps results/`404`/`409` to HTTP. No business logic. |
| **Service** | `<domain>/service.py` | Dispatch/orchestration. Delegates to the DAO. Postgres is the source of truth; Debezium publishes the changes to Kafka. |
| **Models** | `<domain>/models.py` | Pydantic `*Create` / `*Update` / full models. The single schema contract shared by the API, the DAO, and (mirrored) the frontend types. |
| **DAO** | `<domain>/db_sink.py` | Data-access object: the domain's PostgreSQL DDL, column list, row↔model mapping, and CRUD — built on the shared pool in `db.py`. |
| **Inventory** | `<domain>/inventory.py` | CSV-backed seed store. Loads the committed seed CSV into typed models used to seed PostgreSQL. |

Cross-cutting modules keep the slices DRY:

* `db.py` — one lazily-created connection pool, a `cursor()` context manager (commit/rollback/return-to-pool), and reusable `init_schema` / `seed_if_empty`
  / CDC-publication helpers. Each `db_sink` supplies only its own DDL and mapping; the connection and transaction mechanics are written once here.
* `bootstrap.py` — on startup (`main.py` lifespan), creates all tables + the `c360_cdc_publication`, then seeds **customers → accounts → cards → transactions** in FK order, each table only if empty (idempotent).
* `config.py` — environment-derived `Settings` (`DATABASE_URL`, Kafka/SR credentials, topic names, Flink / Lightning coordinates, plus `DEBEZIUM_CONNECT_URL` and `RTCE_TABLES` used by the resources row). `.env.example` documents every key.

**Who owns Kafka.** Debezium (local container or the managed connector on RDS) is the only producer of the `cdc.public.*` topics; the backend has no Kafka producer for these entities.

A new domain is added by copying the slice, registering its router in `main.py`, and adding its `init_db` + `seed_from_csv` to `bootstrap.py`.

## Execute during development


* Start the database server
    ```sh
    ./IaC/local/start_local_pg_server.sh --seed
    ```

* Start Debezium to publish the change events to Confluent Cloud (see [local CDC](local_cdc.md))
    ```sh
    ./IaC/local/start_debezium.sh
    ```

* Optionally start Prometheus and Grafana (the sidebar link points to `http://localhost:3002`, see [Monitoring](monitoring.md))
    ```sh
    ./IaC/local/monitoring/start_monitoring.sh
    ```

* Start the backend
    ```sh
    cd apps/backend
    uv run python -m uvicorn main:app --reload
    ```

    Access to REST API: [http://localhost:8000/docs](http://localhost:8000/docs)


* Start the user interface
    ```sh
    cd apps/frontend
    npm run dev
    ```

    Access to the webapp: [http://localhost:5173/](http://localhost:5173/)
    
## Database schema

The database has four tables. The seeding order respects foreign-key dependencies: `customers → accounts → cards → transactions`.

* Customers:
    ```sql
    CREATE TABLE IF NOT EXISTS customers (
        customer_id     UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
        first_name      VARCHAR(100)    NOT NULL,
        last_name       VARCHAR(100)    NOT NULL,
        email           VARCHAR(255)    NOT NULL UNIQUE,
        phone           VARCHAR(30),
        date_of_birth   TIMESTAMPTZ,
        gender          VARCHAR(20),
        address         VARCHAR(500),
        city            VARCHAR(100),
        state           VARCHAR(100),
        postal_code     VARCHAR(20),
        country         VARCHAR(60)     NOT NULL DEFAULT 'US',
        customer_since  TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
        segment         VARCHAR(50),    -- e.g. 'RETAIL', 'SMB', 'ENTERPRISE'
        status          VARCHAR(20)     NOT NULL DEFAULT 'ACTIVE',
        created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
        updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
        yearly_income   NUMERIC(18, 2),
        retirement_age  INTEGER,
        credit_score    INTEGER
    )
    ```

* Accounts:
    ```sql
    CREATE TABLE IF NOT EXISTS accounts (
        account_id      UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
        customer_id     UUID            NOT NULL REFERENCES customers(customer_id),
        account_number  VARCHAR(20)     NOT NULL UNIQUE,
        account_type    VARCHAR(30)     NOT NULL,  -- 'CHECKING', 'SAVINGS', 'CREDIT', 'LOAN'
        currency        CHAR(3)         NOT NULL DEFAULT 'USD',
        balance         NUMERIC(18, 2)  NOT NULL DEFAULT 0.00,
        credit_limit    NUMERIC(18, 2),            -- populated for CREDIT / LOAN accounts
        opened_date     DATE            NOT NULL DEFAULT CURRENT_DATE,
        closed_date     DATE,
        status          VARCHAR(20)     NOT NULL DEFAULT 'ACTIVE',
        created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
        updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
    )
    ```

* Cards:
    ```sql
    CREATE TABLE IF NOT EXISTS cards (
        card_id         UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
        account_id      UUID            NOT NULL REFERENCES accounts(account_id),
        card_brand      VARCHAR(30)     NOT NULL,
        card_type       VARCHAR(20)     NOT NULL,
        card_number     VARCHAR(19)     NOT NULL UNIQUE,
        expires         DATE            NOT NULL,
        has_chip        BOOLEAN         NOT NULL DEFAULT TRUE,
        credit_limit    NUMERIC(18, 2),
        created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
        updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
    )
    ```

* Transactions:
    ```sql
    CREATE TABLE IF NOT EXISTS transactions (
        transaction_id   UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
        account_id       UUID           REFERENCES accounts(account_id),
        customer_id      UUID           NOT NULL REFERENCES customers(customer_id),
        transaction_type VARCHAR(30)    NOT NULL,  -- 'DEBIT', 'CREDIT', 'TRANSFER', 'FEE', 'INTEREST'
        amount           NUMERIC(18, 2) NOT NULL,
        currency         CHAR(3)        NOT NULL DEFAULT 'USD',
        description      VARCHAR(500),
        merchant_name    VARCHAR(200),
        merchant_category VARCHAR(100),
        channel          VARCHAR(50),   -- 'ONLINE', 'ATM', 'POS', 'MOBILE', 'BRANCH'
        status           VARCHAR(20)    NOT NULL DEFAULT 'COMPLETED',
        transacted_at    TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
        posted_at        TIMESTAMPTZ,
        created_at       TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
        card_id          UUID           REFERENCES cards(card_id),
        use_chip         VARCHAR(30),
        merchant_city    VARCHAR(100),
        merchant_state   VARCHAR(50),
        zip              VARCHAR(10),
        CONSTRAINT transactions_account_or_card_chk
            CHECK (account_id IS NOT NULL OR card_id IS NOT NULL)
    )
    ```

## Query Customer Profile Facts

To query customer profiles directly from Kafka, there are multiple capabilities available. Using SQL as an interface and the Streamhouse architecture, it is possible to leverage a Flink snapshot query via the Confluent Cloud REST API for Flink statements, or use the Confluent Lightning Query via the Real-Time Context Engine.

### Analytics Page

The Analytics page (`/analytics`) stacks four blocks, top to bottom:

1. the **resources row** (below),
2. the *Customer lookup via Flink snapshot query* widget,
3. the **CRM dashboard** (`fct_c360_profile` & CRM summary) with KPI tiles and distribution charts,
4. the *Customer lookup via RTCE* widget (Lightning Query).

#### Streamhouse resources row

The row at the top presents the current resources of the demonstration as four cards joined by arrows (Capture → Transport → Transform → Serve), one per stage of the Streamhouse pipeline:

| Card | Headline | Source (probed by the backend) |
|---|---|---|
| **Capture** | `N source connectors` — how many are `RUNNING` | Kafka Connect REST of the Debezium worker (`DEBEZIUM_CONNECT_URL`, default `http://localhost:8083`): `GET /connectors?expand=status` |
| **Transport** | `N Kafka topics` — raw CDC vs derived split | Kafka REST v3 (`KAFKA_REST_ENDPOINT`, or derived from `KAFKA_BOOTSTRAP_SERVERS` on port 443) with the Kafka API key. Internal topics (`_*`, `my_connect_*`) are not counted |
| **Transform** | `N Flink statements` — how many are running | The Data Products status providers, de-duplicated by node id across data products |
| **Serve** | `N Lightning tables` — table names | The `RTCE_TABLES` list (default `fct_c360_profile,fct_crm_summary,fct_hourly_tx_metrics`), reported once the Lightning Global key is configured |

* Backend: `GET /api/v1/analytics/resources` ([api/analytics_resource.py](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/api/analytics_resource.py)) calls `analytics/resources.py`, which probes the four stages concurrently. The endpoint always answers `200` with four cards in pipeline order; a stage that cannot be probed (service down, missing credentials) is returned with `available=false`, a `null` count and an explanatory `detail`, so one broken stage never blanks the row.
* Frontend: `components/ResourcesRow.tsx` renders the cards from `getResources()` in `api/analytics.ts`. An unavailable card shows `— <noun>` and its reason. If the request itself fails, the row is hidden instead of showing an error.

#### CRM Data Products

The C360 analytics dashboard (KPI tiles and distribution charts) does not pull every customer row and aggregate in the backend. The aggregates are materialized in Flink as a dedicated **CRM analytic data product** — five small tables built from `fct_c360_profile`:

| Table | Grain | Feeds in the dashboard |
|---|---|---|
| `fct_crm_summary` | one global row (`qscope='ALL'`) | KPI totals, averages, data-quality rollup |
| `fct_crm_by_segment` | per customer segment | segment counts + balance-by-segment |
| `fct_crm_by_generation` | per generation segment | generation counts |
| `fct_crm_by_gender` | per gender | gender counts |
| `fct_crm_by_country` | per country | country counts (top-8 + "Other") |

In live mode the backend (`analytics/providers.py`) runs five trivial `SELECT *` **snapshot queries** — one per table — concurrently through the `confluent-sql` DB-API driver,

![](./diagrams/snapshot_q_crm.drawio.png)

and `analytics/crm_aggregate.py` folds the pre-aggregated rows into the dashboard payload (`DataAnalytics`). Only the summary rows cross the wire; the aggregation stays in Flink. 

![](./images/app/fct_c360_profile_db.png)

* code involved:

  * [api/analytics_resource.py](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/api/analytics_resource.py)
  * [analytics/service.py](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/analytics/service.py)
  * [analytics/providers.py](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/analytics/providers.py)
  * [analytics/crm_aggregate.py](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/analytics/crm_aggregate.py) to build aggregates for dashboard
  * [analytics/resources.py](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/analytics/resources.py) to build the resources row

### Snapshot Query

The frontend exposes a widget to query customer profile given his/her name. Once clicking on `Search` the front end first goes to load customer record from the database via the customer service and resources and the get the profile by running a Flink Snapshot query to get the data out of the fact c360 profile topic/table:

![](./images/app/snap_query_carter.png)

The process flow looks like:

![](./diagrams/snapshot_q_app_flow.drawio.png)

### Lightning Query Integration

The Frontend also exposes a widget to get a customer c360 profile given his/her last name

![](./images/app/LT_execution_carter.png)

This time the application logic flow leverages a client that use the REST API of lightning table:

![](./diagrams/app/LT_app_flow.drawio.png)

(The customer record is loaded from the database.)

### Real-Time Context Engine

This time the 'Assistant' user interface is to emulate an agent to call the [Confluent real-time context engine](https://docs.confluent.io/cloud/current/ai/real-time-context-engine/overview.html) to get real-time customer 360 profile data. 

![](./images/app/querying_with_chat_rtce.png)

In a developer-centric demonstration, we would use a tool like Claude Code, Codex, or similar. Here we want to simulate a business user who wants to get business data directly from Kafka.

* The frontend exposes a chat interface [/pages/ChatPage.tsx](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/frontend/src/pages/ChatPage.tsx) with a sendChatMessage(text, history) javascript method to reach the backend via a HTTP POST to `/chat`
* The backend resource [api/chat_resource.py](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/api/chat_resource.py) export an async function, which delegates to the service layer
  ```python
  @router.post("", response_model=ChatResponse, status_code=200)
  async def post_chat(request: ChatRequest) -> ChatResponse:
    return await service.get_reply(request)
  ```

* The [service](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/chat/service.py) runs the Agno agent against the local LLM + RTCE context-engine MCP server. It never raises: when the LLM / RTCE configuration is incomplete, or the agent fails, it returns a friendly reply with `source_mode="error"` (otherwise `"live"`). `GET /chat/welcome` serves the empty-state greeting (`CHAT_FIRST_PROMPT`) and `POST /chat/reset` closes a session.
* [Agno agent](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/chat/agent.py) wires a local OpenAI-compatible LLM (an MLX server) to the Confluent Real-Time Context Engine context-engine MCP server. 
  ```python
    model, server_params = _build_model_and_params()
    async with MCPTools(
        server_params=server_params,
        transport="streamable-http",
        timeout_seconds=_MCP_TIMEOUT_SECONDS,
    ) as tools:
        agent = Agent(model=model, tools=[tools], instructions=_INSTRUCTIONS, markdown=False)
        result = await agent.arun(input=prompt)
    return (result.content or "").strip()
  ```

The MCP server URL is derived from the Confluent (`config.settings.rtce_mcp_url()`). Auth is HTTP Basic with the org-wide GLOBAL key/secret. [Agno](https://docs.agno.com/tools/mcp/overview) SDK offers a set of constructs to simplify the definition of agent with prompt, tools, persistence...

It is interesting to note that an MCP `ClientSession` is stateful and single-session over streamable-HTTP. The implementation uses a session initiated from the frontend and maintained until the user resets it. The `session_id` is a cache key plus an Agno session ID. The frontend generates a UUID on the first submit, displays it, and sends it on every turn. A **Reset** button closes the server-side connection and starts a new UUID. Conversation continuity stays frontend-driven: the history is sent from the UI and injected into the prompt. The cache is purely for connection/agent reuse to reduce latency. The `session_id` also tags the Agno run for observability. The connection is lazily created on the first message of a session (preserving graceful degradation) and reused until reset. The idle TTL is set to 30 minutes, and a max-sessions cap evicts stale ones; app shutdown closes all. A per-session lock serializes a session's turns with support for reconnect-on-failure.

Here is component view of the integration:

![](./diagrams/app/chat_rtce.drawio.png)

When `CHAT_PRODUCE_CONVERSATIONS=true` (off by default so a laptop without a broker never attempts a connection), each successful turn is also emitted by `chat/conversation_producer.py` to the `agent_conversations` topic as two linked Avro events (request + response) for downstream Flink intent analysis. The producer is best-effort: a Kafka failure never breaks the reply.

### Get Data Product Lineage and Metrics

The last part of the demonstration is to present a Flink-focused lineage with a data product view.

* The frontend uses a [DataProductsPage](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/frontend/src/pages/DataProductsPage.tsx) and [StatementGraphPage](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/frontend/src/pages/StatementGraphPage.tsx). The graph polls statement status every 5 seconds (`GET /data-products/{id}/status`, with a `running / total` rollup), loads per-node metrics on drill-down, and shows a month-to-date Flink cost banner (`GET /data-products/{id}/cost`, polled every 5 minutes because billing data lags by about a day).

![](./images/app/statement_graph.png)

* The backend exposes a REST resource in [api/data_product_resource.py](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/api/data_product_resource.py) backed by `data_products/service.py`, `data_products/providers.py`, and `data_products/confluent_client.py`, following the same vertical-slice pattern.
* The list of data products comes from JSON descriptor files in `data_products/descriptors/` (currently `c360`, `crm` and `fraud`); each graph is a static definition built from the dbt pipelines.
* To build those JSON manifests there is a tool, [build_descriptors](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/scripts/build_descriptors.py), which offers a CLI to read `dbt manifest.json` and create the expected files for the backend:
  ```sh
  cd pipelines
  uv run python ../scripts/build_descriptors.py
  ```

* To get live metrics the backend calls the Confluent Cloud REST API via `data_products/confluent_client.py`; the metrics query differs depending on whether the `table_type` is `"streaming_table"` or `"materialized_table"`.

### Scenarios: Transaction Generation and Complex Event Processing

The frontend [`ScenariosPage`](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/frontend/src/pages/ScenariosPage.tsx) (`/scenarios`; the former `/cep` route redirects to it) has two sections. In both cases the rows are written to PostgreSQL and Debezium propagates them to Kafka.

**Transaction generation** — backed by `transactions/generator.py` and `transactions/streamer.py`, exposed in `api/transaction_resource.py`:

| Action | Endpoint | Behavior |
|---|---|---|
| Create 200 transactions | `POST /transactions/generate` | Random realistic back-dated transactions across all active accounts and cards; `count` (1 to 500) defaults to the generator's `DEFAULT_COUNT` of 200. The result opens `GeneratedTransactionsPage`. `409` when no active account exists |
| Create transactions for Mr Carter | `POST /transactions/generate?customer_id=…&count=20` | Same, limited to one customer's accounts and cards |
| Run continuous transactions | `POST /transactions/stream/start`, `POST /transactions/stream/stop`, `GET /transactions/stream` | One background stream per process; each tick writes a transaction timestamped now, every `interval_seconds` (default `TX_INTERVAL_SECONDS`, 0.1 to 60). The page polls the status every 2 seconds |

**Complex event processing** — the **scenarios** domain (`scenarios/registry.py`, `scenarios/runner.py`, `scenarios/service.py`) drives the CEP demonstration. `api/scenario_resource.py` lists the pre-scripted transaction sequences (`GET /scenarios`) and runs one (`POST /scenarios/{id}/run`); the page lists the registered scenarios, lets the user select one and trigger it, so the Flink `MATCH_RECOGNIZE` queries fire.

Three scenarios are currently registered:

| Scenario ID | Label | Pattern (Flink table) | Description |
|---|---|---|---|
| `fraud-probe` | Fraud Probe | `fct_fraud_probe` | Micro-charge followed by two large charges on the same card — classic card-cloning pattern |
| `merchant-streak` | Merchant Streak | `fct_merchant_streak` | Three consecutive transactions in the same merchant category — loyalty signal |
| `smb-spike` | SMB Spike | `fct_smb_spike` | Three large business charges followed by a reversal — anomalous expense spike |

## Tests

Both tiers are tested independently, and the test layout mirrors the module layout above — one test file per layer per domain.

### Backend (`apps/backend/tests`, pytest)

Configured in `pyproject.toml` (`testpaths = ["tests"]`, `pythonpath = ["."]`). Fixtures live in `tests/conftest.py`. The suite is split so most of it runs with
**no infrastructure**:

* **Unit / isolated** — the bulk of the suite. Exercises each layer at its boundary with the dependency mocked:
  * `test_*_models.py` — Pydantic validation and defaults on the model contract.
  * `test_*_inventory.py` / `test_*_seed.py` — CSV load, row↔model mapping, and idempotent seeding.
  * `test_*_api.py`, `test_cors.py` — router behavior via FastAPI `TestClient` (status codes, `404`/`409` mapping, CORS headers), with the DAO stubbed.
  * `test_scenarios_*.py` — scenario registry, runner logic, and service, all stubbed against the DB.
  * `test_transactions_generate.py`, `test_transactions_stream.py` — random generation and the continuous streamer.
  * `test_chat_*.py` — agent, service, and conversation producer unit tests.
  * `test_data_products_*.py` — descriptor builder, descriptor parsing, and live-metric queries.
  * `test_crm_*.py` — CRM aggregate folding and snapshot provider.
  * `test_analytics_*.py` — analytics API, service, by-id lookup and the Lightning client.
  * `test_analytics_resources.py` — the resources row: each stage probe (Debezium, Kafka REST, Flink status, Lightning) with the HTTP boundary stubbed, including the unavailable paths.
* **Postgres integration** — `test_*_postgres.py`. These require a live database and are **auto-skipped when `DATABASE_URL` is unset** (via the `skip_without_postgres` fixture / `requires_postgres` marker).

Seed isolation: the session-scoped `isolate_seed_csvs` fixture copies the committed seed CSVs to a temp dir and points `*_CSV_PATH` at the copies, so tests never mutate the checked-in seed files.

```sh
cd apps/backend
uv run pytest                 # unit suite (postgres tests skip without DATABASE_URL)
DATABASE_URL=postgresql://dbadmin:localdevonly@localhost:5432/c360db \
  uv run pytest               # include the postgres integration tests
```

### Frontend (`apps/frontend/src`, Vitest + Testing Library)

Vitest with jsdom and React Testing Library; global setup in `src/test/setup.ts`. Tests sit next to the code they cover (`*.test.ts(x)`):

* `src/api/*.test.ts` — the `request()` wrapper and each domain client, with `fetch` mocked: URL/method/body construction, `204` handling, and `ApiError`
  mapping from error bodies.
* `src/pages/*.test.tsx`, `src/components/*.test.tsx` — page and component rendering, routing, form submission, and the confirm/delete flows, with the
  `api/` modules mocked. This includes the Analytics resources row (rendered stages, unavailable stage, hidden row on failure) and the sidebar links.

```sh
cd apps/frontend
npm test            # vitest run (CI mode)
npm run test:watch  # watch mode
```


## Tools 

[Kaggle Transaction dataset](https://www.kaggle.com/datasets/computingvictor/transactions-fraud-datasets?resource=download)
