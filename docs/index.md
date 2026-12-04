---
hide:
  - toc
---


<div class="sh-hero" markdown>

# Streamhouse Customer 360

<p class="sh-tagline">Synchronize a change in business state <strong>everywhere it is used</strong>: from a database transaction, through Kafka and Flink on Confluent Cloud, to the data lake and to the applications and AI agents that depend on it.</p>

<div class="sh-cta" markdown>
[Run the demo](demo_script.md){ .md-button .md-button--primary }
[Deploy it](local_cdc.md){ .md-button }
[Source code](https://github.com/jbcodeforce/streamhouse_c360_demo){ .md-button }
</div>

<div class="sh-stages">
<a href="#hybrid-ingestion">Capture</a>
<a href="#cdc-envelope-automatic-processing-to-upsert-tables">Transport</a>
<a href="#dbt-deployment-materialized-and-streaming-tables">Transform</a>
<a href="#snapshot-query">Serve</a>
<a href="#purpose">Govern</a>
</div>

![Transactions captured from PostgreSQL by Debezium, flowing through Kafka topics and Flink processing, down to the Iceberg data lake and the serving layer](./images/hero_streamhouse.svg)

</div>

<h2>Key Capabilities</h2>

<div class="grid cards sh-tiles" markdown>

-   ![](./images/ccloud/cdc_topics.png){ loading=lazy }

    **Hybrid CDC ingestion**

    Local PostgreSQL and Debezium feeding Confluent Cloud topics. [Explore](#hybrid-ingestion)

-   ![](./images/dbt_lineage_graph.png){ loading=lazy }

    **Flink pipelines with dbt**

    Streaming and materialized tables deployed with `dbt run`. [Explore](#dbt-deployment-materialized-and-streaming-tables)

-   ![](./images/snap_query_carter.png){ loading=lazy }

    **Snapshot queries**

    Bounded Flink queries from the web app. [Explore](#snapshot-query)

-   ![](./images/notebook_and_LT.png){ loading=lazy }

    **Lightning queries and notebooks**

    Millisecond lookups on golden records with the Real-Time Context Engine. [Explore](#lightning-query)

-   ![](./images/app/cep_fraud.png){ loading=lazy }

    **Fraud detection with CEP**

    Pattern matching over the transaction stream. [Explore](#complex-event-processing-for-fraud-detection)

-   ![](./images/app/querying_with_chat_rtce.png){ loading=lazy }

    **Chat with business data**

    A local LLM calling the Real-Time Context Engine as a tool. [Explore](#chat-with-business-data-leveraging-the-real-time-context-engine)

-   ![](./images/app/statement_graph.png){ loading=lazy }

    **Flink statement lineage**

    Live graph of the statements that build a data product. [Explore](#flink-pipeline-lineage)

-   ![](./images/app/crm_billing_graph.png){ loading=lazy }

    **Billing per pipeline**

    Monthly cost by Flink pipeline, from the Confluent REST API. [Explore](#billing-aggregation)

-   ![](./diagrams/app/account.drawio.png){ loading=lazy }
    
    **Transactional Outbox Pattern**
    
    [Explore](./outbox.md)

    

-   ![](./images/monitoring/grafana_dashboard.png){ loading=lazy }
    
    **Prometheus & Grafana Monitoring**
    Live dashboard for the Streamhouse resource with Prometheus and Grafana.  
    [Explore](./monitoring.md)
</div>



## Purpose

The purpose of this repository is to implement a Customer 360 streaming data pipeline that integrates operational databases (PostgreSQL, DB2, etc.) with event streaming, Change Data Capture (CDC), and modern lakehouse analytical sinks.

This is one possible demonstration of the [Streamhouse architecture](https://streamhouse.com) with Confluent Cloud products.

<figure markdown='span'>
![](./images/app/home_page.png)
<caption>**The home page of the application to drive the demonstration**</caption>
</figure>

From a business requirement point of view, **the goal is to demonstrate how to synchronize a change in business state everywhere it is used.**

The user story for the demonstration is:

> As a data architect, I want to deliver business entity updates to every system and person that depends on them, at the same time, so that no team operates on a **stale or conflicting copy** of that fact.

The Streamhouse data architecture continuously captures and processes changes as they happen, governs that data, and makes the same trusted business context available to applications, agents, and analytics without requiring additional data copies and pipelines.

At a high level, the Streamhouse reference architecture looks like the figure below:

<figure markdown='span'>
![](./diagrams/stream-arch.drawio.png)
<caption>Streamhouse Capabilities</caption>
</figure>

The architecture provides a capture layer that brings data into a centralized messaging platform, which transports and persists records defined by structured schemas. A layer of transformation, data enrichment, and data analytics constructs serves golden records to downstream processing. Those golden records, which represent valuable business events or data analytics products, can be consumed by AI agents to build their own fresh context.

When the architecture is applied to the Confluent technology stack, Streamhouse is supported by the following components:

<figure markdown='span'>
![](./diagrams/stream-cc-arch.drawio.png)
<caption>Streamhouse With Confluent Cloud</caption>
</figure>

1. **Capture** is done by different Kafka source connectors.
1. **Transport** is supported by Kafka brokers and topics, with contracts in Schema Registry.
1. **Transform** is done by Confluent Cloud for Flink, with stateless or stateful logic to build golden records and business events.
1. **Serve** is supported by Flink snapshot queries, Kafka sink connectors, and Tableflow, which writes Iceberg tables to object storage. The Real-Time Context Engine is also a serving layer for AI agents and interactive Jupyter data science notebooks.
1. **Governance** is done by Schema Registry and other end-to-end governance capabilities.


### Shifting to real-time processing

Classical context for data transformation is to move, transform and load data from operational data plane to analytical data plane

![](https://jbcodeforce.github.io/flink-studies/methodology/diagrams/data_op_data_planes.drawio.png)

The medallion architecture, a three-layered approach, is a common framework for organizing data lakes.

![](https://jbcodeforce.github.io/flink-studies/methodology/diagrams/medallion_arch.drawio.png)

The classical high-level approach to move data from Kafka topics to lake house often relies on complex ETL pipelines, manual data wrangling, and custom governance processes. It is error prone, work to map each one into an Iceberg table by hand.

![](https://jbcodeforce.github.io/flink-studies/techno/diagrams/tf_hl_current_flow.drawio.png)

The bronze landing zone will have raw tables with Iceberg Metadata. The different ELT batch processing pipelines address deduplication, business metric creations, enforcing business rules and constraints. SQL based ETL processing can easily ported to real-time processing: we recommend [reading this chapter](https://jbcodeforce.github.io/flink-studies/methodology/data_as_a_product/) to review the methodology to develop Streamhouse solution.  See also [this flink project tool](https://github.com/jbcodeforce/flink-tools-for-agents/tree/main/tools/) to jump start your Kimball Flink project. 

In a lot of event-driven architectures, the data is already in Kafka, therefore it is more efficient in term of cost to do transformation, enrichment, filtering from bronze to gold in real-time processing within Flink.

So the classical batch processing can be shifted to the left of the architecture by doing transformation, filtering, and deduplication to build the silver layer in Kafka topics using Flink processing.

<figure markdown='span'>
![](./diagrams/raw-to-sink.drawio.png)
</figure>

The business logic that applies to data in Kafka topics and Flink tables can be built in Flink to create gold records. Those gold records, representing dimensions and facts, can be persisted long term in object storage as Iceberg tables. External query engines and a federated catalog can be used on top of those Iceberg tables. Most of the logic done in batch should be easily ported to real-time processing. Still, some considerations like state size, always-on streaming processing, time, and watermarks add to the semantic complexity.

Adopting an event-driven architecture, silver and gold topics/ business events are reusable and not just usable for analytic query engines.

## Capabilities demonstrated

### Hybrid ingestion

One path of the demonstration runs the database and the Debezium connector on local servers (the user's laptop, to keep the demonstration simple). The CDC connector is connected to a Confluent Cloud Kafka cluster, creates the expected topics and schemas, and then processes changes from the source database into the Kafka topics:

<figure markdown='span'>
![](./diagrams/hybrid/comp_view.drawio.png)
<caption>Hybrid ingestion from local servers</caption>
</figure>

[See this note](./local_cdc.md) for details on how to run this approach.

### CDC Managed Connector

The alternative to the previous deployment is to make the database accessible from the Confluent Cloud VPC and use a managed connector deployment.

* [See this note for Terraform-based deployment](./sre_ccloud_tf.md/#defining-confluent-cloud-resources-with-terraform)
* [See this note for Confluent Cloud Console-driven deployment](./sre_ccloud.md#create-debezium-cdc-v2-kafka-connector)

### Infrastructure as Code

The Confluent Cloud resources (Kafka cluster, default topics, service accounts, role bindings, API keys, and secrets) are created with Terraform.
One important aspect of the deployment is to isolate data products in their own compute pools, and to run Flink snapshot queries on at least one separate compute pool:


<figure markdown='span'>
![](./diagrams/flink-cp.drawio.png)
<caption>Flink compute pools - clear separation of concerns</caption>
</figure>

[See this note for details](./sre_ccloud_tf.md)

### CDC envelope automatic processing to upsert tables

When tables are created by the Debezium connector, their `changelog.mode` is set to `retract` if the source table in the SQL database has no primary key.

```sql
WITH (
  'changelog.mode' = 'retract',
  'kafka.cleanup-policy' = 'delete',
  'key.format' = 'avro-registry',
  'scan.startup.mode' = 'earliest-offset',
  'value.format' = 'avro-debezium-registry'
)
```

It is still possible to alter the default settings so developers can work on the CDC envelope and operation. This pattern is demonstrated for `cdc.public.customers` in [this SQL](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/pipelines/models/crm/sources/src_customers.sql):

```sql
 SELECT
    customer_id,
    coalesce(IF(op= 'd', before.first_name, after.first_name), 'NULL') as first_name,
    coalesce(IF(op= 'd', before.last_name, after.last_name), 'NULL') as last_name,
    coalesce(IF(op= 'd', before.email, after.email), 'NULL') as email,
    coalesce(IF(op= 'd', before.phone, after.phone), 'NULL') as phone,
    TO_TIMESTAMP_LTZ(IF(op= 'd', before.date_of_birth, after.date_of_birth), 'yyyy-MM-dd''T''HH:mm:ss.SSSSSS''Z''') as date_of_birth,
    coalesce(IF(op= 'd', before.gender, after.gender), 'NULL') as gender,
    TO_TIMESTAMP_LTZ(IF(op= 'd', before.created_at, after.created_at), 'yyyy-MM-dd''T''HH:mm:ss.SSSSSS''Z''') as registration_date,
    coalesce(IF(op= 'd', before.segment, after.segment), 'NULL')   as customer_segment,
    TO_TIMESTAMP_LTZ(IF(op= 'd', before.customer_since, after.customer_since), 'yyyy-MM-dd''T''HH:mm:ss.SSSSSS''Z''') as customer_since,
    coalesce(IF(op= 'd', before.city, after.city), 'NULL') as city,
    coalesce(IF(op= 'd', before.state, after.state), 'NULL') as state,
    coalesce(IF(op= 'd', before.postal_code, after.postal_code), 'NULL') as postal_code,
    coalesce(IF(op= 'd', before.country, after.country), 'NULL') as country,
    `$rowtime` as event_ts
    FROM {{ source('cdc', 'customers') }}
```

### dbt deployment, materialized and streaming tables

Confluent has developed two Python modules: [`dbt-confluent`](https://pypi.org/project/dbt-confluent/) (adapts dbt-core to Confluent Cloud) and [`confluent-sql`](https://pypi.org/project/confluent-sql/) (a Python DB-API 2.0 compatible driver that runs snapshot and streaming queries with different cursors).


<figure markdown='span'>
![](./diagrams/dbt_cc.drawio.png){ width=600 }
<caption>dbt confluent plugin to deploy Flink streaming queries</caption>
</figure>

All the Flink statements presented in this repository are deployed using Confluent dbt. Project management is complemented by other personal CLIs.

[See this note](./build_flink_dsp.md) to review the development approach and deployment pattern using dbt for this solution.

[See Confluent dbt product documentation](https://docs.confluent.io/cloud/current/flink/operate-and-deploy/deploy-flink-dbt.html) and for dbt beginners, see my [dbt summary and how-to chapter.](https://jbcodeforce.github.io/flink-studies/coding/dbt/)

### Lateral snapshot join on slow-moving, seeded data

A common data enrichment pattern is to join streaming records with reference data, which changes less frequently. There are multiple ways to support this integration, but in Confluent Cloud it is best to deploy the reference data in a Kafka topic so it can be reused for any enrichment. The [new lateral snapshot feature in Flink](https://docs.confluent.io/cloud/current/flink/reference/queries/joins.html#lateral-snapshot-joins) helps with these kinds of joins.

The reference data is defined in the [pipelines/seeds](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/pipelines/seeds) folder as a set of two csv files, and deployed simply by running:
```sh
dbt seed
```

The resulting Kafka topics, and schemas are created in Confluent Cloud.

* [seeds/country_codes.csv](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/pipelines/seeds/country_codes.csv) has 249 ISO 3166-1 countries with alpha-2 code, alpha-3 code, numeric code, and name. The `country_code` key matches `customers.country`.
* [seeds/currency_codes.csv](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/pipelines/seeds/currency_codes.csv) has 178 ISO 4217 currencies with code, numeric code, and name. The `currency_code` key matches `transactions.currency`.
* [seeds/seeds.yml](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/pipelines/seeds/seeds.yml) adds descriptions, plus `unique` and `not_null` tests on the two key columns.

The snapshot lateral join query is implemented in the [transaction CDC processing]() with the following example:

```sql
WITH card_account AS (
  select 
    a.account_id, 
    a.customer_id, 
    a.balance as account_balance, 
    a.credit_limit as account_credit_limit,
    c.card_id,
    c.card_brand, 
    c.card_type, 
    c.has_chip, 
    c.credit_limit as card_credit_limit
    from {{ ref('src_accounts') }}  as a 
    JOIN LATERAL SNAPSHOT(
        input => TABLE  {{ ref('src_cards') }},
        n_time => DESCRIPTOR($rowtime),
        load_completed_idle_timeout => INTERVAL '1' MINUTE
    ) AS c
    ON a.account_id = c.account_id
    )
```

Another example to get join from seed reference data:

```sql
    SELECT
        t.*,
        cur.currency_code_numeric,
        cur.currency_name
    FROM relevant_tx AS t
    LEFT JOIN LATERAL SNAPSHOT(
        input => TABLE {{ ref('currency_codes') }},
        on_time => DESCRIPTOR($rowtime),
        load_completed_idle_timeout => INTERVAL '30' SECONDS
    ) AS cur
    ON t.currency = cur.currency_code
```


### Snapshot query

dbt supports running materialized tables and streaming tables. The Confluent REST API exposes a "run Flink statement" operation that can also be used for snapshot queries. The backend application uses the [confluent-sql](https://pypi.org/project/confluent-sql/) module to demonstrate the integration inside a human-facing dashboard.

[See this Confluent client code](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/analytics/confluent_sql_client.py#L51), which can be summarized as getting a connection using environment variables like the compute pool dedicated for snapshot queries:

```python
s = self._settings
try:
    conn = confluent_sql.connect(
        organization_id=s.FLINK_ORG_ID,
        environment_id=s.FLINK_ENV_ID,
        cloud_provider=s.CLOUD_PROVIDER,
        cloud_region=s.CLOUD_REGION,
        compute_pool_id=s.FLINK_SNAPSHOT_COMPUTE_POOL_ID,
        flink_api_key=s.FLINK_API_KEY,
        flink_api_secret=s.FLINK_API_SECRET,
        database=s.FLINK_DATABASE,
        database_kafka_cluster_id=s.KAFKA_CLUSTER_ID,
    )
    ...
    cur = conn.cursor()  # snapshot mode is the default
    cur.execute(sql)
    columns = [d[0] for d in (cur.description or [])]
```

### Lightning query

The Confluent Cloud [Real-Time Context Engine](https://docs.confluent.io/cloud/current/ai/real-time-context-engine/overview.html) (RTCE) exposes a Flink-maintained table for current-state point lookups over HTTP: a single synchronous POST returns the table's current rows in milliseconds.

The request uses HTTP Basic auth with a dedicated *Global* resource API key (``CONFLUENT_GLOBAL_KEY``/``SECRET``, provisioned by ``IaC/ccloud/lightning.tf``) and a body scoped by ``catalog_name`` = environment *ID* and ``database_name`` = Kafka cluster *ID* (IDs, not the display names that the Flink SQL Statements API uses).

See the [HTTP client code reference](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/analytics/lightning_client.py).

<figure markdown='span'>
![](./diagrams/app/LT_app_flow.drawio.png){ width=600 }
<caption>Chat with the Real-Time Context Engine</caption>
</figure>

### Interactive data science with Jupyter Notebooks & Lightning queries

Data scientists and ML engineers can perform exploratory data analysis and feature extraction directly against the real-time Streamhouse state without waiting for batch ETL or staging database copies. By executing HTTP queries against Confluent Cloud's **Lightning Query API** (Real-Time Context Engine), results from golden record fact tables (like `fct_c360_profile`) return in milliseconds directly into Python `pandas.DataFrame` structures.

A ready-to-run notebook is provided at [`notebooks/c360_profile_lightning_query.ipynb`](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/notebooks/c360_profile_lightning_query.ipynb), illustrating:
- Sub-second (< 300 ms) point lookups by customer primary key.
- Customer segment analysis (e.g. `SMB` vs. `PRIVATE` average balances and transaction volumes).
- Direct bridge between streaming state and Python data science / AI workflows.

![](./images/notebook_and_LT.png)

[See the demonstration script](./demo_script.md#11-data-science-and-ad-hoc-analytics-with-jupyter-notebook) for how to run the notebook.

### Complex event processing for fraud detection

Because the use case is based on transactions, it is easy to demonstrate fraud detection patterns using Flink CEP capabilities.

### Chat with business data leveraging the Real-Time Context Engine

The frontend exposes a panel with a chat interface that demonstrates a local LLM calling a tool to query the Confluent Real-Time Context Engine for data exposed with Lightning tables.
<figure markdown='span'>
![](./images/app/querying_with_chat_rtce.png){ width=500 }
<caption>Chat with the Real-Time Context Engine</caption>
</figure>

The architecture looks like in the figure below:

<figure markdown='span'>
![](./diagrams/app/chat_rtce.drawio.png){ width=600 }
<caption>Chat with the Real-Time Context Engine</caption>
</figure>


### Flink pipeline lineage

The REST API and the dbt manifest help to build a Flink statement pipeline lineage, by data analytics product. The web interface lists the current data analytics products:

<figure markdown='span'>
![](./images/app/select_data_products.png)
</figure>

Once one is selected we can see the Flink statements lineage:

<figure markdown='span'>
![](./images/app/statement_graph.png)
<caption>Flink Statement Graph</caption>
</figure>

The code that supports the implementation is in [backend/data_products/confluent_client.py](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/data_products/confluent_client.py). 

### Billing aggregation

The frontend also exposes the monthly dollar amount per Flink pipeline:


<figure markdown='span'>
![](./images/app/crm_billing_graph.png)
<caption></caption>
</figure>

The code that supports the implementation is in [backend/data_products/confluent_client.py](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/apps/backend/data_products/confluent_client.py), and uses the REST API for billing combined with compute pool and statement name information. 

### Tableflow 

Tableflow is enabled at the topic level. It may be done via User interface, CLI, dbt or terraform. As [Confluent dbt adapter](zhttps://docs.confluent.io/cloud/current/flink/operate-and-deploy/dbt-adapter-reference.html#tableflow) supports defining Tableflow within the config, we will use this approach for some of the fact tables.


```json
{{ config(
    materialized='materialized_table',
    tableflow={
        'table_formats': ['ICEBERG'],
        'storage': {'kind': 'Managed'},
        'config': {
            'retention_ms': 604800000,
            'error_handling': {'mode': 'LOG', 'target': 'error_log'},
        },
    },
) }}
```

Configuring Tableflow requires a Confluent Cloud global API key (global_api_key and global_api_secret in your profile) rather than a region-scoped Flink API key

#### The Key Steps

To use your own buckets:

1. Create an S3 Bucket/ Azure Storage/ GCP cloud storage  or use Confluent storage service (based on s3)
1. Establish a secure connection between Confluent Cloud and your AWS account.
1. Create IAM Policies and Roles: Define permissions for S3 access and create an IAM role that Confluent Cloud can assume.
1. Enable Tableflow: Activate Tableflow for specific Kafka topics to begin syncing data to your S3 bucket.

[See this lab](https://github.com/confluentinc/confluent-cloud-flink-workshop/blob/master/tableflow-labs/lab3.md) for step by step instruction using the AWS and Confluent consoles.


#### Integrate TableFlow Catalog with AWS Glue Catalog and then Query with Athena

1. Create a Glue Provider Integration: Set up a separate IAM role and permissions for Glue access.
1. Configure Catalog Integration: Link Confluent Cloud to AWS Glue Data Catalog to register Iceberg tables.
1. Query with Athena: Use Athena to run SQL queries on the Iceberg tables synced by Tableflow.


### Future features

* [ ] How to propagate delete operations to the sink bucket.
* [ ] Add a virtual shopping assistant to simultaneously query against a particular customer’s shopping history—stored in open table formats—while joining on their current browsing activity as a real time feed.
* [ ] Iceberg table and Tableflow enabled in dbt.
* [ ] Tableflow catalog in sync with the AWS Glue Catalog.
* [ ] AWS Athena integrated with the AWS Glue Catalog for the defined Kafka cluster, so the Iceberg tables can be seen and queried.
* [ ] Add a page after *Assistant*: take the matches of `fct_fraud_probe`, call an agent whose only tool is the RTCE MCP server over `fct_c360_profile`, and write its verdict to a `fraud_decisions` topic that the UI polls. It reuses everything already in place (the scripted CEP scenarios, the Lightning Table) and shows the three modes cooperating instead of competing. 

### Architecture

The generic application behavior is:

* Microservice applications write to database tables.
* A PostgreSQL database server hosts the tables.
* The Debezium CDC Kafka connector creates one topic per table and defines the schemas in Schema Registry.
* A set of Flink queries prepares the data to build Customer 360 analytics metrics, which are served in sink topics.
* Sink topics are processed by Tableflow to export data as Iceberg tables / Parquet files into object storage.
* External catalogs are kept in sync with the Tableflow catalog.
* A web application supports demonstrating Streamhouse capabilities.

Two architectures are presented in this repository: one purely in the cloud, and one hybrid with a local server, database, and CDC feeding the Confluent Cloud Kafka cluster and Streamhouse:

=== "Hybrid cloud"

    This is the simplest deployment: the database and code run locally, with Confluent Cloud providing Kafka, Flink, Tableflow, and Streamhouse components.

    <figure markdown='span'>
    ![](./diagrams/app/stream-cut1-local-arch.drawio.png)
    <caption>Local Database - Confluent Cloud Streamhouse</caption>
    </figure>

    * The PostgreSQL server runs locally in a container (on Mac; Docker Compose on Windows is not yet supported).
    * A Kafka Connect Debezium container image runs locally to capture changes from the 3 tables into the `cdc.public.*` topics.
    * The web app runs locally.

    The web app provides simple navigation to create, update, and delete customers and accounts. Transactions can only be created.

    <figure markdown='span'>
    ![](./images/app/customers.png)
    <caption>Application Customers Page</caption>
    </figure>

=== "Cloud VPC to VPC"
    The end-to-end, more complex architecture looks like the following figure:

    <figure markdown='span'>
    ![](./diagrams/app/stream-cut1-arch.drawio.png)
    <caption>Cloud Deployment - Confluent Cloud Streamhouse</caption>
    </figure>

    * The application runs on an EC2 host.
    * The PostgreSQL database server runs on AWS RDS.
    * The Debezium CDC Kafka connector is deployed as a managed service.
    * The Kafka cluster, Schema Registry, Real-Time Context Engine, Tableflow, and Flink jobs run on Confluent Cloud.

    !!! note "Note"
        Because it is more complex to deploy, this architecture is still under construction and testing.


#### Web app backend architecture

The web app and backend that support running the demonstration have the following components:

<figure markdown='span'>
![](./diagrams/app/backend.drawio.png)
<caption>Application High Level Component View</caption>
</figure>

* This emulates a microservice implementation in which each service is responsible for the life cycle of its own business entity. A future evolution is to implement the [CQRS pattern](https://jbcodeforce.github.io/eda-studies/patterns/cqrs/) and deploy each component as a standalone application.
* [See implementation details for developers who want to update this demonstration](./web_app_design.md)


---

## Actors

The Streamhouse architecture offers services for three different actors:

1. Site Reliability Engineer (SRE)
1. Data Engineer
1. Application Developer

### SRE

This use case demonstrates the tasks an SRE needs to perform to prepare an environment that supports the architecture above.

There are two ways to execute those tasks: via the Confluent Cloud Console, or via infrastructure as code using Terraform. The following bullet points are generic task descriptions that apply to both approaches (some are for production deployment only).

1. Create the Confluent Cloud environment, API keys and secrets, service accounts, role bindings, and Kafka cluster.
1. For production deployment, create a private network and a network link to Confluent Cloud.
1. Create a Schema Registry for a given environment.
1. Create a Flink compute pool.
1. Create source databases, for example, an RDS service with a PostgreSQL instance.
1. Create the Debezium CDC source connector for the database tables using Terraform.
1. Create the SQL tables in the selected PostgreSQL database: accounts, customers, and transactions.

*This list will be updated as this demonstration is implemented.*

### Data Engineer

The following steps are generic and may be supported by different tools:

1. Create a dbt project to manage Flink statements in a git repository. One approach is to use the star schema (see the note below).
1. Develop Flink queries using Confluent Cloud Workspace cells.
1. Save queries to files in the git repository and transform them for dbt.
1. Deploy the Flink logic using the dbt CLI: `dbt run`.

*This list will be updated as this demonstration is implemented.*

We recommend organizing the Flink statements using the [**star model**](http://jbcodeforce.github.io/flink-studies/cookbook/pm/?h=star+model#the-star-schema), a multidimensional data model used to organize data in a data warehouse. It denormalizes business data into dimensions and facts. The `fact` table sits at the center of the star schema and records *what* happened, as quantitative, measurable events. The `dimension` tables (the "context") surround the fact table and provide the who, what, where, when, and why.

### Application Developer

The following steps are generic and may be supported by different tools:

1. Define the contract for data and analytics, and the methodology for engaging with data engineers as part of the microservice design.
1. Maintain schema evolution with full transitivity.
1. Integrate data in Kafka via Lightning queries or snapshot queries.

*This list will be updated as this demonstration is implemented.*

* The web app, delivered as an MVP, illustrates the integration of these new query capabilities to serve data to applications.

--- 

## Clean Up

> [!WARNING]
> **Don't skip this!** [See special chapter](./cleanup.md)
>
> Avoid unexpected charges by cleaning up when you're done.

## Sources for information

* [My living Flink study book](https://jbcodeforce.github.io/flink-studies/) with best practices, methodology, and code samples
* [Confluent Stream Processing with Confluent Cloud for Apache Flink](https://docs.confluent.io/cloud/current/flink/overview.html)
* [Streamhouse](https://streamhouse.com/) web site
* [Your Business, Always Current. Streamhouse - The Data Architecture for the Age of AI.](https://master.www.confluent.io/blog/streamhouse-your-business-always-current/)
* [Connect to RDS using psql](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ConnectToPostgreSQLInstance.psql.html)
* [Troubleshooting connections to your RDS for PostgreSQL instance](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ConnectToPostgreSQLInstance.Troubleshooting.html)
* [Event-driven architecture and design patterns - JBoyer's book](https://jbcodeforce.github.io/eda-studies/)

!!! info "Version"
    **Last updated:** 2026-11-24
