# Build Flink Processing

!!! info "Version"
    **Last updated:** 2026-12-02

This section addresses the Flink pipeline definition and management using [Confluent dbt](https://pypi.org/project/dbt-confluent/) plugin.

The dbt project is in the [`pipelines/`](https://github.com/jbcodeforce/streamhouse_c360_demo/tree/main/pipelines) folder.

*As of 11/24* all commands were performed on MacOS.

## What is built

We want to implement the following pipeline to process the raw/bronze layer of records coming out of the CDC Debezium source kafka connector (cdc.*):

<figure markdown='span'>
![](./diagrams/stream-flink.drawio.png)
</figure>

To a silver layer which includes clean source data, with no duplicate, reflecting a canonical model and filtered records. The golden layer includes the `star schema` dimensions and facts. 

For this demonstration the following data products are implemented:

| product name | scope |
| --- |--- |
| c360-profile | defines analytics about a customer based on the buying transactions done so far |
| crm-summary | Customer Relationship management analytics. |

The Confluent Cloud Flink statement organization reflects the medallion and star schema structure. The Flink statements run in a compute pool already created via the Terraform deployment (or reused and referenced in `FLINK_COMPUTE_POOL_ID`).


## Prerequisites

1. Be sure to get the last version of [Confluent dbt](https://pypi.org/project/dbt-confluent/), getting from PyPi: adapt the version in [pipelines/pyproject.toml](https://github.com/jbcodeforce/streamhouse_c360_demo/tree/main/pipelines/pyproject.toml)
  ```yaml
    dependencies = [
    "dbt-confluent>=0.6.0"
    ]
  ```

1. Start virtual environment to run dbt
  ```sh
  cd pipelines
  source .venv/bin/activate
  # if new version was specified
  uv sync
  ```

1. To connect to Confluent Cloud, dbt needs the API keys, secrets and ids as environment variables. This script loads them from the Terraform outputs (see [Defining Confluent Cloud Resources with Terraform](sre_ccloud_tf.md)):

    ```sh
    # still in pipelines
    source ../scripts/set_env_from_tf.sh
    ```

    As an alternative, load the `apps/backend/.env` file that the script writes:

    ```sh
    set -a; source apps/backend/.env; set +a
    ```

    Verify the settings via:
    ```sh
    printenv
    ```


1. Normally on brand new project, `dbt init` is run. [See Confluent dbt documentation](https://docs.confluent.io/cloud/current/flink/operate-and-deploy/deploy-flink-dbt.html#step-2-create-and-connect-a-dbt-project). Init build also a `$HOME/.dbt/profiles.yml` file that includes references to Confluent cloud environment (or other dbt backend).



### Initialize a shift-left project

1. First, create the pipeline folder to manage the different Flink SQL statements, using the star schema pattern. This can be done manually or using a tool from [flink-tools-for-agents](https://github.com/jbcodeforce/flink-tools-for-agents/tree/main/tools/dbt) project, which complement the dbt Confluent CLI:
    ```sh
    git clone https://github.com/jbcodeforce/flink-tools-for-agents.git
    cd flink-tools-for-agents
    # run shift left for dbt project
    uv run sl-dbt init ~/Code/streamhouse_c360_demo
    ```

    Here is the expected structure:
    ```sh
    streamhouse_c360_demo
    ├── docs
    ├── IaC
    ├── local-tests
    ├── pipelines
    ├── sl_dbt.yaml
    └── tools
    ```

1. Add a data analytic product named `c360`, to keep metrics for the Customer 360 view.
    ```sh
    uv run sl-dbt add-data-product ~/Code/streamhouse_c360_demo c360
    ```

    Here is the expected structure:
    ```sh
    pipelines
        ├── dbt_project.yml
        ├── macros
        ├── models
        │   └── c360
        │       ├── dimensions
        │       ├── facts
        │       └── sources
        ├── pyproject.toml
        ├── seeds
        └── tests
    ```

1. Add one table as output of deduplicating raw customer data and filtering unnecessary records:

    ```sh
     uv run sl-dbt add-table ~/Code/streamhouse_c360_demo src_customers c360 --table-type  src
    ```

    ```sh
    pipelines
        ├── dbt_project.yml
        ├── macros
        ├── models
        │   └── c360
        │       ├── dimensions
        │       ├── facts
        │       ├── schema.yml
        │       └── sources
        │           ├── src_customers.sql
        │           └── src_customers.yml
        ├── pyproject.toml
        ├── seeds
        └── tests
    ```

## Study & analyze existing data

1. Use the Confluent Cloud Workspace to develop query by using an incremental approach: starts by selecting the different sources, to assess data quality. We will illustrate the approach for beginner.

    1. Assess the source table structure. Run the SQL: `show create table cdc.public.customers`
        ![](./images/flink/show_create_table.png)

        We can observe that the Debezium envelope is already transformed to the sub-schema. We can verify the schema definition in Schema Registry has a `before` and `after` envelope. Go to the Schema Registry page and select `cdc.public.customers-value`. The schema has Debezium fields: `before`, `after`, `op`...

        ![](./images/flink/schema_customer.png)

        The reason is the default format for the value and the key are set as:
        ```sh
        value.format' = 'avro-debezium-registry'
        ```
        which means the Kafka Source connector inside Confluent Cloud Flink uses a specific [deserializer that processes the envelop model](https://docs.confluent.io/cloud/current/flink/reference/serialization.html#debezium-format).

        We can do the same for: `show create table cdc.public.accounts;` and `show create table cdc.public.transactions;`

        We can also discover that by default the changelog mode is set to `retract`. This is due to the CDC Debezium configuration that may not have defined the primary key mapping. If the Kafka topic has `cleanup.policy` set to `compact`, the `changelog.mode` is set to `upsert` instead.
        With `retract` mode we cannot run snapshot queries, only streaming queries.

???- info "CDC with Debezium"
    Debezium ensures that all changes for a single database row are sent to the same Kafka partition. Debezium uses the table's Primary Key as the Kafka message key. Kafka guarantees total order of messages within a single partition.

    All updates to the account_number = 'ACC0005' go to the same kafka partition. With one partition, Flink will have one source operator and order will be kept. Flink partitioning use the key defined for the sink table, or the joins condition.

    Flink uses a set of internal mechanisms to ensure that the logical order of database changes is preserved, even when performing complex operations like joins or windowing. As input streams are upserts, Flink maintains a materialized state and uses retraction logic to keep state per key.

    CDC streams contain INSERT, UPDATE (often split into UPDATE_BEFORE and UPDATE_AFTER), and DELETE operations. If a record in the left table is updated, Flink sends a "retraction" (a -D or -U message) to the join operator to "undo" the previous join result before emitting the new one.

    Flink often inserts a hidden operator called ChangelogNormalize. This operator keeps the latest state of each primary key in memory. If Debezium sends updates out of order (due to a rare Kafka retry), this operator can reconcile them to ensure only the "latest" version is joined.

    For time window, ordering may not be that critical. Still, Flink may use the timestamp of the source.ts_ms or the kafka $rowtime. Flink reorders record internally based on the used timestamp before putting them into a window. A late event may go out of the window. The watermark settings are important. A watermark is a "marker" in the stream that tells Flink: "I am confident no more messages with a timestamp earlier than X will arrive." Flink waits for the watermark to pass the end of a window before it calculates and emits the result.

    Flink 1.19+ introduced direct support for Changelog Window Aggregation. This allows the window to subtract the "old" values and add the "new" values if an update arrives for a record already counted in a window.

    The debezium configuration, for confluent cloud managed connector is in [IaC/connector/connector.tf](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/IaC/connector/connector.tf) 

    for local execution, the configuration is in [the shell script](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/IaC/local/start_debezium.sh)

1. Look at some data and select only active customers:
    ```sql
    SELECT * FROM `j9r-env`.`j9r-kafka`.`cdc.public.customers` where status = 'ACTIVE';
    ```

1. Because the changelog mode is retract or upsert, within the topic there will be no duplicate for the current customers, accounts and transactions, the following query helps to validate that:
    ```sql
        with deduped_customer as (
        SELECT 
                customer_id,
            FROM `cdc.public.customers`
        ),
        numdup as (SELECT
            customer_id,
            count(*) as num_records
        FROM deduped_customer
        group by customer_id)
        select * from numdup where num_records > 1
    ```

    ![](./images/flink/no_duplicate.png)

1. We can continue the data analysis and finally build the following Flink SQL for filtering and data cleaning. See the [Flink source processing folder](https://github.com/jbcodeforce/streamhouse_c360_demo/tree/main/flink_sqls).



### Sources

The first layer of models references the existing CDC topics, declared in [`pipelines/models/sources.yaml`](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/pipelines/models/sources.yaml):

```yaml
version: 2
sources:
- name: cdc
  schema: "{{ env_var('KAFKA_CLUSTER_NAME') }}"
  tables:
  - name: customers
    identifier: cdc.public.customers
  - name: accounts
    identifier: cdc.public.accounts
    description: accounts information for a customer
  - name: transactions
    identifier: cdc.public.transactions
    description: Topic 'cdc.public.transactions'.
  - name: cards
    identifier: cdc.public.cards
    description: Topic 'cdc.public.cards'.
```

* Important to note that the database name for the `schema` entry, is defined as Kafka cluster name.

### Models

The models are organized by data product under [`pipelines/models`](https://github.com/jbcodeforce/streamhouse_c360_demo/tree/main/pipelines/models): `c360`, `crm` and `fraud`. Each product has a `sources`, `dimensions` and `facts` folder, and each model has a `.sql` file and a `.yml` file. Models are linked with `ref()`, so a model can depend on a model of another product: the `c360` dimensions use `src_accounts` and `dim_customers` from `crm`.


```sh
models
├── c360
│   ├── dimensions
│   │   ├── dim_account_tx_agg.{sql,yml}
│   │   ├── dim_transactions.{sql,yml}
│   │   └── dim_tx_x_account.{sql,yml}
│   ├── facts
│   │   ├── fct_c360_profile.{sql,yml}
│   │   ├── fct_crm_summary.{sql,yml}
│   │   ├── fct_hourly_tx_metrics.{sql,yml}
│   │   └── fct_merchant_streak.{sql,yml}
│   └── sources
│       └── src_transactions.{sql,yml}
├── crm
│   ├── dimensions
│   │   └── dim_customers.{sql,yml}
│   ├── facts
│   │   ├── fct_crm_by_country.{sql,yml}
│   │   ├── fct_crm_by_gender.{sql,yml}
│   │   ├── fct_crm_by_generation.{sql,yml}
│   │   └── fct_crm_by_segment.{sql,yml}
│   └── sources
│       ├── src_accounts.{sql,yml}
│       ├── src_cards.{sql,yml}
│       └── src_customers.{sql,yml}
├── fraud
│   └── facts
│       ├── fct_fraud_probe.{sql,yml}
│       └── fct_smb_spike.{sql,yml}
├── deploy_manifest.json
└── sources.yaml
```

| Model | Product | Inputs | Materialization | Goal |
| ----- | ------- | ------ | --------------- | ---- |
| `src_transactions` | c360 | `cdc.public.transactions` | streaming table | Deduplicate, flatten, filter, transform |
| `src_accounts` | crm | `cdc.public.accounts` | streaming table | Deduplicate, flatten, filter, transform |
| `src_cards` | crm | `cdc.public.cards` | streaming table | Deduplicate, flatten, filter, transform |
| `src_customers` | crm | `cdc.public.customers` | streaming table | Deduplicate, flatten, filter, transform |
| `dim_customers` | crm | `src_accounts`, `src_cards`, `src_customers` | streaming table | Customer dimension, with its accounts and cards |
| `dim_transactions` | c360 | `src_transactions`, `src_customers`, seeds `currency_codes` and `country_codes` | materialized table | Enrich transactions with currency, customer and country |
| `dim_account_tx_agg` | c360 | `src_accounts`, `dim_transactions` | materialized table | Transaction aggregates per account |
| `dim_tx_x_account` | c360 | `dim_customers`, `dim_account_tx_agg` | materialized table | Transaction and account metrics per customer |
| `fct_c360_profile` | c360 | `dim_customers`, `dim_tx_x_account` | materialized table | Customer 360 profile, served by the RTCE Lightning API |
| `fct_crm_summary` | c360 | `fct_c360_profile` | materialized table | CRM analytics, served by the RTCE Lightning API |
| `fct_merchant_streak` | c360 | `src_transactions` | streaming table | CEP: three or more consecutive transactions in the same merchant category |
| `fct_crm_by_country`, `_by_gender`, `_by_generation`, `_by_segment` | crm | `dim_customers` | materialized table | CRM aggregates |
| `fct_fraud_probe` | fraud | `src_transactions` | streaming table | CEP: small card-test charge followed by large charges |
| `fct_smb_spike` | fraud | `src_transactions`, `src_customers` | streaming table | CEP: large debits followed by a credit on an SMB account |

Each model needs the definition of the table it creates as sink. As an example, here is the [`dim_account_tx_agg.yml`](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/pipelines/models/c360/dimensions/dim_account_tx_agg.yml) file of the dimension that computes the account aggregations:

```yaml
models:
- name: dim_account_tx_agg
  description: "Aggregates cross account"
  config:
    contract:
      enforced: true
  columns:
  - name: account_id
    data_type: varchar(2147483647)
    constraints:
      - type: not_null
      - type: primary_key
        expression: "not enforced"
  - name: customer_id
    data_type: string
  - name: account_type
    data_type: string
  - name: account_status
    data_type: string
  - name: balance
    data_type: DECIMAL
  - name: txn_count
    data_type: BIGINT
  - name: txn_total
    data_type: DECIMAL
  - name: last_transacted_at
    data_type: timestamp_ltz
```

[To get some tricks and how tos, see this chapter](https://jbcodeforce.github.io/flink-studies/coding/dbt/#how-to)


### Debezium envelop processing
To demonstrate Debezium envelop processing, the [src_customers.sql](https://github.com/jbcodeforce/streamhouse_c360_demo/tree/main/pipelines/models/crm/sources/src_customers.sql) includes hooks to change the cdc table definition settings:
    ```sql
         pre_hook=[
        "ALTER TABLE {{ source('cdc', 'customers') }} SET ( 'changelog.mode' = 'append')", 
        "ALTER TABLE {{ source('cdc', 'customers') }} SET ('value.format' = 'avro-registry')",
    ]
    ```

With this configuration, it is now possible to work on the before and after fields.
    ```sql
    SELECT
        coalesce(IF(op= 'd', before.first_name, after.first_name), 'NULL') as first_name,
        ...
        TO_TIMESTAMP_LTZ(IF(op= 'd', before.created_at, after.created_at), 'yyyy-MM-dd''T''HH:mm:ss.SSSSSS''Z''') as registration_date,
        ...
    FROM {{ source('cdc', 'customers') }}
    ```

For the records loaded the first time into the topic the `op` = r. Deduplication may done by using row_number() function. 



## Deploy

### dbt profile

1. To be able to connect to Confluent Cloud, within the backend component,  we need to set the environment variables for API keys and secrets. The following script loads those from Terraform output
    ```sh
    source ./scripts/set_env_from_tf.sh
    ```

    Alternatively, source the `.env` file under `apps/backend/`.

1. `dbt` needs models. The first layer is the references to existing CDC topics [see pipelines/models/sources.yaml](https://github.com/jbcodeforce/streamhouse_c360_demo/tree/main/pipelines/models/sources.yaml) file.

    ```yaml
    version: 2
    sources:
    - name: cdc
    schema: "{{ env_var('KAFKA_CLUSTER_NAME') }}"
    tables:
    - name: customers
        identifier: cdc.public.customers
    - name: accounts
        identifier: cdc.public.accounts
        description: accounts information for a customer    
    - name: transactions
        identifier: cdc.public.transactions
        description: Topic 'cdc.public.transactions' — registered via sl-dbt get-schema-existing-topic-to-dbt.
    ```

1. Be sure to modify your `.dbt/profiles.yml` with the following element.
    ```yaml
    cc_flink:
        outputs:
            dev:
                cloud_provider: '{{ env_var(''CC_PROVIDER'') }}'
                cloud_region: '{{ env_var('CC_REGION'') }}'
                compute_pool_id: '{{ env_var('FLINK_COMPUTE_POOL_ID'') }}'
                dbname: '{{ env_var('KAFKA_CLUSTER_NAME'') }}'
                environment_id: '{{ env_var('ENVIRONMENT_ID'') }}'
                execution_mode: streaming_query
                flink_api_key: '{{ env_var(''FLINK_API_KEY'') }}'
                flink_api_secret: '{{ env_var(''FLINK_API_SECRET'') }}'
                organization_id: '{{ env_var(''CC_ORG_ID'') }}'
                statement_label: dbt-confluent
                statement_name_prefix: dbt-
                threads: 4
                type: confluent
        target: dev
    ```

    This is a generic profile for Confluent Cloud  that uses environment variables to avoid sharing secrets in yaml file.

    The `compute_pool_id` of the profile is overridden per data product in `dbt_project.yml`: `c360` models run on `FLINK_COMPUTE_POOL_ID` and `crm` adn`fraud` models run on `FLINK_CRM_COMPUTE_POOL_ID`. This lets the Cost API attribute to present the cost per product.

### Deployment Patterns

dbt supports different ways to manage dependencies. We can use tags, folders, or the dependency tree. Run the commands from the `pipelines` folder.


* Load the reference data (the `country_codes` (ISO 3166-1 country codes) and `currency_codes` (ISO 4217 currency codes) seeds), needed by `dim_transactions`:
    ```sh
    uv run dbt seed
    ```
* Deploy all the sources that are the first level of flink statements to deploy
```sh
# within the pipelines folder:
dbt run --select c360.sources  crm.sources  --full-refresh
```
* Deploy the facts and its parents
```sh
# within the pipelines folder:
dbt run --select +c360.facts.fct_c360_profile
# Deploy other product
dbt run --select +crm.facts
uv run dbt run --select +fraud.facts
```




After editing a query, run `dbt run --full-refresh` on the model to redeploy it. This is required for the CEP models (`fct_merchant_streak`, `fct_fraud_probe`, `fct_smb_spike`).

## Test the pipeline

The tests run against the deployed, populated tables on Confluent Cloud. Each test is a Flink SQL query submitted by dbt-confluent. Run them from the `pipelines` folder, with the same environment variables as for `dbt run`:

```sh
uv run dbt test                            # all tests
uv run dbt test --select test_type:singular    # the SQL tests in pipelines/tests/
uv run dbt test --select test_type:generic     # the data_tests declared in the model .yml files
uv run dbt test --select assert_fct_crm_summary_reconciles
```

* **Generic tests** (`data_tests` in the model `.yml` files): `not_null` on every primary key, plus `unique` on all of them except `src_transactions`, `src_transactions_v2` and `src_accounts`. Those three are changelog streams with no upsert, so a key legitimately appears more than once (duplicate CDC events).
* **Singular tests** ([`pipelines/tests/`](https://github.com/jbcodeforce/streamhouse_c360_demo/tree/main/pipelines/tests)): each file returns the failing rows, so zero rows means the test passes.
    * Source filters: no `CANCELLED` transactions, no `SUSPENDED` accounts, no cards without an account, no NULL merchant state/zip.
    * Reconciliation: `fct_crm_by_*` and `fct_crm_summary` totals equal their upstream `dim_customers` / `fct_c360_profile` (strict equality, so run them once the pipeline has caught up).
    * `fct_hourly_tx_metrics`: valid 1-hour windows and a unique composite key.
    * CEP outputs (`fct_fraud_probe`, `fct_smb_spike`, `fct_merchant_streak`): every match respects the pattern thresholds. They pass on an empty table.

Each test takes about 10 seconds, because it submits a Flink statement.


## Undeploy

As dbt does not support undeploying, we need another tool to manage the drop table and undeploy operations. The [flink-tools-for-agents](https://github.com/jbcodeforce/flink-tools-for-agents/tree/main/tools/flink) project includes tools to define a manifest of metadata about existing statements and then perform deploy, undeploy, and drop tables.

This repository has one in [`pipelines/models/deploy_manifest.json`](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/pipelines/models/deploy_manifest.json). It defines:

* the statement groups `c360_pipeline`, `crm_pipeline` and `fraud_pipeline`, in deploy order;
* the `drop_tables` groups `c360`, `crm`, `fraud`, `cdc`, `connect` and `seeds`.

Regenerate the manifest if models were added or removed (the clone of `flink-tools-for-agents` is next to this repository):

    ```sh
    cd flink-tools-for-agents
    uv run generate-manifest --sql-dir ../streamhouse_c360_demo/pipelines/models --overwrite
    ```



See [dedicated cleanup chapter](./cleanup.md)

