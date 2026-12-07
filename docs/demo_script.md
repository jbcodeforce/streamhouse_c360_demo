# Demonstration Script

!!! info "Version"
    **Last updated:** 2026-12-07

We may demonstrate the Streamhouse architecture in different ways, using one of the approaches implemented in this repository:

1. **Hybrid cloud:** Local database, local Kafka Connect Debezium, writing database changes directly to Kafka topics defined within a Confluent Cloud Kafka cluster. [Read this section below](#run-with-local-database-get-started-locally)
2. **Cloud deployment VPC to VPC**: Run Database on AWS, with Kafka Connector in Confluent Cloud as managed connector, defined to get data from the database to Kafka topics. This approach has cost for the services on AWS.

For each approach the following activities are common:

1.  Deploy Confluent Cloud components: this step creates the Confluent Cloud environment, Kafka cluster, Schema Registry, service accounts, API keys and secrets, and compute pools. We propose two approaches to define the environment and components of this demonstration: one using the Confluent Console and one using Terraform as infrastructure as code:
    * [using Terraform](./sre_ccloud_tf.md).
    * [or using the Confluent cloud console](./sre_ccloud.md)

* [Deploying the Flink pipeline](./build_flink_dsp.md) to build the customer 360 analytics profile using Confluent dbt.
* Run the application with local components and follow the [script below](#demonstration-scenarios)
* Demosntrate the [Jupyter Notebook integration with Streamhouse serve layer, for Ad-hoc Analytics](#11-data-science-and-ad-hoc-analytics-with-jupyter-notebook): Explore the Real-Time Context Engine / Lightning Table using Python and Pandas (`notebooks/c360_profile_lightning_query.ipynb`).

## Run with a remote database server

The goal is to deploy a PostgreSQL instance in AWS RDS with the needed [AWS components](./sre_aws.md) using Terraform. As it involves AWS cost, it is not the recommended for quick demonstration.

The architecture of this approach, at the high-level, looks like:

<figure markdown='span'>
![](./diagrams/app/rds_execution.drawio.png)
</figure>

* Once the Confluent Cloud and AWS resources are created by Terraform, you start the local web application that connects to remote database server, and to Confluent Cloud. To do this deployment see the [SRE doc](./sre_aws.md) to create resources in AWS using Terraform, and [SRE CCloud](./sre_ccloud_tf.md).

* Once resources are deployed, set environment variables to access Confluent Cloud resources, like Kafka, schema Key/secret and bootstrap address. This can be done one time using
    ```sh
    source ./scripts/set_env_from_tf.sh
    ```
    This script will update the `apps/backend/.env`.

    To re-initialize a Terminal with those environment variables (for dbt deploymnet for example) run:

    ```sh
    set -a
    source apps/backend/.env
    set +a
    ```

* It is also possible to use different .env file. Set the `ENV_CONFIG_FILE` environment variable to the `.env` file so the application can load the environment configuration. This method can help you maintain different `.env` files for different environments.
    ```sh
    # The following is the default setting
    export ENV_CONFIG_FILE=./apps/backend/.env
    ```

* Start the local webapp with remote RDS database
    ```sh
    ./scripts/run_dev.sh --db rds
    ```

* [Follow with demonstration script](#demonstration-scenarios)

## Run with Local Database Get started locally

This approach uses the database and the Kafka connector locally and the web app runs to access data locally:

<figure markdown='span'>
![](./diagrams/app/local_execution.drawio.png)
</figure>

* Be sure to have the Confluent Cloud resources created with Terraform. To do this deployment see the [SRE doc](./sre_ccloud_tf.md)
* Be sure the Terminal shell session has the environment variables set. 
    ```sh
    # First time to recreate .env
    source ./scripts/set_env_from_tf.sh
    # Or once .env is created
    set -a
    source apps/backend/.env
    set +a
    ```
* Set where to find the specific `.env` file. You can use different .env file and reference it via environment variable:
    ```sh
    # default setting:
    export ENV_CONFIG_FILE=$PWD/apps/backend/.env
    ```
* Start the local Postgresql server
    ```sh
    # With creation of Postgresql tables and creates some records
    ./IaC/local/start_local_pg_server.sh --seed
    # restarting an existing instance
    ./IaC/local/start_local_pg_server.sh 
    ```

    You should get some report like:
    ```
    ┌─────────────────────────────────────────────────────────┐
    │  Local PostgreSQL connection details                    │
    ├─────────────────────────────────────────────────────────┤
    │  Host     : localhost                                   │
    │  Port     : 5432                                        │
    │  Database : c360db                                      │
    │  User     : dbadmin                                     │
    │  Password : localdevonly                                │
    └─────────────────────────────────────────────────────────┘
    ```



* Start Debezium Server
    ```sh
    ./IaC/local/start_debezium.sh 
    ```

    You should get:
    ```sh
    Ensuring Connect metadata topics exist …
    Pulling Debezium image (if not cached) …
    Starting Debezium worker on port 8083 …
    Waiting for the Connect REST API …
    Connect REST API is ready (4s).
    Applying connector 'postgres-cdc' …
    ✅ Connector 'postgres-cdc' is RUNNING.

    Connect REST API : http://localhost:8083
    PostgreSQL       : ......:5432/c360db (publication c360_cdc_publication, slot debezium_slot)
    Kafka            : pkc......us-west-2.aws.confluent.cloud:9092
    Topics           : cdc.public.customers, cdc.public.accounts, cdc.public.cards, cdc.public.transactions

    Status : curl -s http://localhost:8083/connectors/postgres-cdc/status | jq
    ```

    The last curl command returns

    ```json
    {
        "name": "postgres-cdc",
        "connector": {
            "state": "RUNNING",
            "worker_id": "192.168.64.63:8083"
        },
        "tasks": [
            {
            "id": 0,
            "state": "RUNNING",
            "worker_id": "192.168.64.63:8083"
            }
        ],
        "type": "source"
    }
    ```

## Demonstration Scenarios

**[Optional]** to demonstrate the integration with Confluent Real-Time Context Engine, we can use a local LLM sreved with oMLX (or ollama):

* Download [omlx](https://omlx.ai/) or [ollama](https://ollama.com/)
* Download one of the models from Huggingface: `Ornith-1.5-9B-MLX-8bit`

    ![](./images/hf_download.png)

* Start the server
    ```sh
    omlx start
    ```


### 1. Go to the web app main page

[Web page is http://localhost:5173/](http://localhost:5173/)

<figure markdown='span'>
![](./images/app/home_page.png)
</figure>

### 2. Deploy the Flink Statements / Materialized Tables

If not done before, you can review the deployment of the different flink pipelines. Here is a static view from `dbt docs serve` executed under the pipelines folder.

<figure markdown='span'>
![](./images/dbt-pipeline-fc360.png)
</figure>

* Deploy the Flink statements using dbt
    ```sh
    cd pipelines
    source .venv/bin/activate
    # verify the Confluent dbt version, if needed, update, change in pyproject.yaml in pipelines folder
    dbt version
    # Deploy the c360 data product from the fact tables to the parents
    dbt run --select +c360.facts
    # Deploy crm
    dbt run --select +crm.facts
    # Deploy fraud
    dbt run --select +fraud.facts
    # Individual table can be deployed too
    dbt run --select c360.dimensions.dim_transactions
    ```

* Once all materialized tables are deployed, we need to enable RTCE on the fact tables. There is a separate terraform to do so.
    ```sh
    # be sure only CONFLUENT_CLOUD_API_KEY and CONFLUENT_CLOUD_API_SECRET are set
    cd IaC/rtce
    terraform apply
    ```

    Should output:
    ```sh
    Apply complete! Resources: 5 added, 0 changed, 0 destroyed.

    Outputs:

    rtce_lightning_api_key_id = "IOG....E"
    rtce_lightning_api_key_secret = <sensitive>
    rtce_lightning_sa_id = "sa-r2z9987"
    rtce_c360_profile_topic_name = "fct_c360_profile"
    rtce_crm_summary_topic_name = "fct_crm_summary"

    ```

    Verify in the console that the `fct_c360_profile` and `fct_crm_summary` topics are enabled:

    <figure markdown='span'>
    ![](./images/LT_in_topic.png)
    </figure>

* Update environment variables to be able to get the Global key and secret needed to run lightning queries and real-time context engine:
    ```sh
    CONFLUENT_GLOBAL_KEY=$(terraform output -raw rtce_lightning_api_key_id)
    CONFLUENT_GLOBAL_SECRET=$(terraform output -raw rtce_lightning_api_key_secret)
    ```

    or to also modify the backend .env file rerun:
    ```sh
    ./scripts/set_env_from_tf.s
    ```

### 3. Customers Management

The goal is to set the context of the application. The customers page presents a list of existing 10 customers loaded from the database:

<figure markdown='span'>
![](./images/app/customers.png)
</figure>

It is possible to add a new customer with the **Add customer** button, or view, update, or delete an existing customer using the action icon. This is not really relevant, except for beginner audiance that needs to understand change data capture.

Select the eye icon for `James Carter` to bring this view:

<figure markdown='span'>
![](./images/app/james_carter.png)
</figure>

A customer may have 0 to n accounts.

#### Accounts Management

The accounts are managed from a customer edit, by adding new accounts. Debit cards are attached to an account, transactions will occur on cards and some on accounts too.

<figure markdown='span'>
![](./images/app/account_view.png)
</figure>

### 4. Use Assistant to query an existing customer

The Flink pipelines creates fact table for customer 360 profile. We can use an AI agent to query this profile using natural language request:

1. Go to Assistant page and enter in the chat:
    ```sh
    what is the profile of jennifer walsh?
    # or
    what is the current profile of Mr Carter?
    ```

    It is possible to illustrate in the oMLX dashboard that the LLM is producing tokens, for the model select. The LLM model  can be changed in the .env file. You need to restart the web app.

2. Here is the current state:
    ![](./images/app/querying_with_chat_rtce.png)

We will add a transaction to see the change propagated to the fact tables.

***This part is showing a dedicated AI agent, defined with tools to query the Confluent Real-time context engine, exposed as MCP server, and querying the Lightning table of the fct_c360_profile topic***

Recall the architecture of this integration looks like

<figure markdown='span'>
![](./diagrams/app/chat_rtce.drawio.png)
</figure>


### 5. Data Products View

This page demonstrates the presentation of Flink statement lineage and metrics by considering data analytics products. 

* First select the Data Products page from the right panel:
    ![](./images/app/select_data_products.png)

    *The number of statements may have evolved*

* See the pipeline graph for one of the data product (e.g. c360):
    ![](./images/app/statement_graph.png)

* Users can drill down to see real-time metrics for one of the statements and the deployed SQL query:
    ![](./images/app/statement_metrics.png)

    The message in and out should be greater than 0 when there are records flowing into the topics.

    The dollar amounts is an example of output of the REST API call on the Confluent billing API. This is consolidated by compute pool. So one recommendation is to have products assign to the same compute pools.



### 6. Analytics Dashboard

The Analytics page illustrates what can be done by directly accessing data in the Streamhouse by reaching the 'Serve' layer:

1. Get the aggregation cross customers. Rather than pulling every customer row and folding it in the backend, the cross-customer aggregates are built in Flink as a **CRM analytic data product** — four small materialized tables ( `fct_crm_by_segment`, `fct_crm_by_generation`, `fct_crm_by_gender`, `fct_crm_by_country`) derived from `dim_customers`, plus the fact tables `fct_crm_summary`, and `fct_c360_profile`. The backend reads them with six simple `SELECT *` **snapshot queries** run concurrently through the `confluent-sql` driver — the aggregation work stays in Flink and only the summary rows reach the backend. This is the Streamhouse pattern: build analytics products in Flink, expose them through a plain query.

    ![](./images/app/fct_c360_profile_db.png)
    *This image may differ over time*

    The backend also returns the elapsed time from a client point of view. A snapshot query spins up a Flink statement, so each runs in roughly 5–8s; the five run concurrently so the dashboard load is bounded by the slowest, not their sum.

1. Using the first entry field, type `Carter` then click `Search`. The backend initiates a snapshot query with customer_id of Mr Carter to get the current value of his profile. This creates a batch Flink Statement, on Confluent Cloud, to get a data for a given user:

    ![](./images/app/snap_query_carter.png)

    The `Lookup` information presents the ellapse time to get the results, this is at the second level. 

    The top row is also demonstrating that we can get a real-time inventory of the current Streamhouse 

### 7. Lightning Table

From the Analytics, we can also demonstrate the same query on Carter Profile with the new Real-time context engine, lightning query engine:

<figure markdown='span'>
![](./images/app/LT_execution_carter.png)
</figure>

We can see that it gets results in 227ms.

The architecture of this application flow looks like:

<figure markdown='span'>
![](./diagrams/app/LT_app_flow.drawio.png)
</figure>

### 8. Transaction Management

The transactions page presents a list of current the transactions in the database, and in the cdc.public.transaction topic:

<figure markdown='span'>
![](./images/app/web_tx.png)
</figure>

Again, this is for demonstration purposes. It is possible to add one transaction, but the scenario page has built-in predefined test scenarios. So the following step can be skipped.


* It is possible to create a transaction manually to test the updates to the fact tables. Here are some valuable data for demonstration:

    * Account: CHK-31429110 (of Jennifer,Walsh with id 345678901235)
    * Select the credit card
    * Enter POS transaction for a RETAIL.

    ![](./images/app/new_tx_walsh.png)

    * Running the following snapshot query in Confluent cloud workspace:
    ```sql
    select * from `cdc.public.transactions` where `customer_id` = '00000000-0000-0000-0000-345678901235'
    ```

    will display all Walsh's transactions.

    * Finally using the Analytics page, and the top dashboard to do the snapshot query on the c360 profile fact table we get the new balance ($1533) and the new transaction count (4):

    ![](./images/app/walsh_profile_from_dash.png) 

### 9. Transaction Generation Scenario

The **Scenarios** page (sidebar entry **Scenarios**

<figure markdown='span'>
![](./images/app/scenario_page.png)
</figure>

Each scenario card has a run button. While it runs the button is disabled, then the card shows the number of transactions written, a short preview, and a **View generated transactions** button that opens the full list. If no active account is available, an error message is displayed.

* **Create 200 transactions:** the backend creates 200 transactions on existing accounts, timestamped from 7 days ago in 15-minute increments, inserts them in Postgres, and Debezium publishes them to the `cdc.public.transactions` topic. Use it to simulate a week of activity.
    ![](./images/app/create_200_tx.png)
* **Create transactions for Mr Carter:** the backend creates 20 random, realistic transactions only on James Carter's accounts and cards (same generator, restricted to his customer id), inserts them in Postgres, and Debezium publishes them to `cdc.public.transactions`. Use it to see Mr Carter's profile evolve.
    ![](./images/app/create_carter_tx.png)

The dashboard analytics should present the changes.


### 10. Complex Event Processing

There are a few Flink statements with a materialized table sink that use the `MATCH_RECOGNIZE` function. To demonstrate these patterns, we need controlled data. The Complex Event Processing section of the Scenarios page offers 3 different scenarios:

* **Fraud Probe:** Card-cloning telltale: a $2.99 verification charge on Carter's CHECKING account is immediately followed by two large charges ($899 + $749). Carter's SAVINGS account gets a benign $45 grocery charge that must NOT trigger the pattern — demonstrating per-account isolation.

    ![](./images/app/cep_fraud.png)

* **Loyalty signal:** Maria Gonzalez makes 3 consecutive FOOD transactions within 10 minutes — coffee, team lunch, client dinner — triggering the merchant-streak pattern. Useful for personalised offers.

    ![](./images/app/cep_merchant_streak.png)

* **SMB Spike:** Business expense anomaly: David Okafor (SMB) makes three large charges ($420 office supplies, $380 cloud software, $610 hardware) followed by a $1,200 expense reversal — all within 15 minutes. Flags the account for relationship-manager review.

    ![](./images/app/cep_spike.png)

### 11. Data Science and Ad-hoc Analytics with Jupyter Notebook

The repository includes a ready-to-run Jupyter notebook at [`notebooks/c360_profile_lightning_query.ipynb`](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/notebooks/c360_profile_lightning_query.ipynb) demonstrating how data scientists, ML engineers, and analysts can interactively query the real-time Customer 360 profile (`fct_c360_profile`) directly from Python using Confluent Cloud's **Lightning Query API** / **Real-Time Context Engine (RTCE)**.

![](./images/notebook_and_LT.png)

#### 1. Setup and Launch

The `notebooks` directory is managed with Astral `uv` and includes all required dependencies (`httpx`, `pandas`, `python-dotenv`, `ipykernel`).

```sh
cd notebooks
uv sync
uv run jupyter lab
# or: uv run jupyter notebook
```

Open `c360_profile_lightning_query.ipynb`.

#### 2. Notebook Workflow & Demonstrations

The notebook walks through:

1. **Environment & Credential Auto-loading**: Automatically loads the Global API key (`CONFLUENT_GLOBAL_KEY` / `CONFLUENT_GLOBAL_SECRET`), Environment ID (`FLINK_ENV_ID`), Kafka Cluster ID (`KAFKA_CLUSTER_ID`), and Cloud region from `apps/backend/.env` or active environment variables.
2. **Lightning Client Implementation**: Executes synchronous HTTP POST requests to `https://sql.{CLOUD_REGION}.{CLOUD_PROVIDER}.confluent.cloud/query/v1alpha1` and maps the JSON response rows and schema directly into a `pandas.DataFrame`.
3. **Sample Profile Query**: Runs `SELECT * FROM fct_c360_profile LIMIT 10` across all 29 enriched customer dimensions and transaction aggregates.
4. **Sub-second Point Lookups**: Demonstrates sub-second (< 300 ms) point lookups by primary key:
    ```sql
    SELECT customer_id, first_name, last_name, customer_segment,
           yearly_income, credit_score, total_balance, txn_count, txn_total
    FROM fct_c360_profile
    WHERE customer_id = '00000000-0000-0000-0000-234567890124'
    ```
5. **Customer Segment Analysis**: Aggregates metrics (e.g., mean credit score, balance, and transaction volume) across customer segments (such as `SMB` and `PRIVATE`) using native Pandas `groupby` operations.
6. **Schema & Types Inspection**: Displays column schemas and data types for all computed fields produced by the Flink SQL dbt pipeline.

### Verify data are in Postgresql tables.

* Start a session in psql:
    ```sh
    container exec -it c360-postgres psql -U dbadmin -d c360db
    ```

    ```sql
    -- Row counts for all three tables
    SELECT 'customers'   AS tbl, COUNT(*) FROM customers
    UNION ALL
    SELECT 'accounts'    AS tbl, COUNT(*) FROM accounts
    UNION ALL
    SELECT 'transactions'AS tbl, COUNT(*) FROM transactions;

    -- Sample a customer with their accounts
    SELECT c.first_name, c.last_name, c.email, c.segment,
        a.account_type, a.balance
    FROM   customers c
    JOIN   accounts a USING (customer_id)
    LIMIT  10;

    -- Recent transactions
    SELECT t.transaction_type, t.amount, t.merchant_name,
        t.merchant_category, t.channel, t.status,
        t.transacted_at
    FROM   transactions t
    ORDER  BY t.transacted_at DESC
    LIMIT  10;

    -- Quit
    \q
    ```

