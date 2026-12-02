# Monitoring

Confluent cloud console offers user interface for compute pool and statement metrics:

* Compute pool metrics
    ![](./images/monitoring/computepool_metrics.png)

* Statement level metrics
    ![](./images/monitoring/statement_metrics.png)

It is possible to enable Prometheus scrapping and build Grafana Dashboard. [See this folder](https://github.com/jbcodeforce/streamhouse_c360_demo/tree/main/IaC/local/monitoring) and the [scripts to start containers for grafana and prometheus](https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/IaC/local/monitoring/start_monitoring.sh)

The [Confluent metrics](https://docs.confluent.io/cloud/current/monitoring/metrics-api.html) are exposed via REST API and can be pulled by Prometheus scrapper.

The demonstration components are:

![](./diagrams/hybrid/monitoring.drawio.png)

## What is built

| Component | Container | Default URL | Role |
|---|---|---|---|
| Prometheus | `c360-prometheus` | `http://localhost:9090` | Scrapes the Confluent Cloud Metrics API every minute and stores the series for 15 days |
| Grafana | `c360-grafana` | `http://localhost:3002` (`admin` / `admin`) | Pre-provisioned with a Prometheus datasource and the **Streamhouse C360 Dashboard** |

Both run locally with the Apple Container CLI on a dedicated `monitoring` network. Ports are bound to `127.0.0.1` only. Everything lives under `IaC/local/monitoring/`:

```text
IaC/local/monitoring/
├── start_monitoring.sh / stop_monitoring.sh
├── prometheus/prometheus.yml.tpl            # template, committed
├── prometheus/prometheus.yml                # generated, gitignored (contains the API secret)
└── grafana/
    ├── datasources/datasource.yml           # Prometheus datasource
    └── dashboards/{dashboard.yml,dashboard.json}
```

## Configuration

### Prometheus

Prometheus has a single scrape job, `Confluent Cloud`, which calls the Confluent Cloud **export** endpoint (Prometheus text format):

```yaml
scrape_configs:
  - job_name: Confluent Cloud
    scrape_interval: 1m
    scrape_timeout: 1m
    honor_timestamps: true
    static_configs:
      - targets:
        - api.telemetry.confluent.cloud
    scheme: https
    basic_auth:
      username: ${CONFLUENT_METRICS_API_KEY}
      password: ${CONFLUENT_METRICS_API_SECRET}
    metrics_path: /v2/metrics/cloud/export
    params:
      "resource.kafka.id":           [ ${CONFLUENT_KAFKA_CLUSTER_ID} ]
      "resource.schema_registry.id": [ ${CONFLUENT_SCHEMA_REGISTRY_ID} ]
      "resource.compute_pool.id":    [ ${CONFLUENT_FLINK_COMPUTE_POOL_IDS} ]
```

Key points:

* **One request, three resource types**: the Kafka cluster, the Schema Registry and the Flink compute pools of the demo. Only these resources are returned, which keeps the response small and the query cost low.
* **Template rendered at each start**: `prometheus.yml.tpl` is rendered by `start_monitoring.sh` into `prometheus.yml`. The generated file holds the API secret and is gitignored: edit the template, never the generated file.
* **One `resource.compute_pool.id` value per Flink pool**: the `CONFLUENT_FLINK_COMPUTE_POOL_IDS` line is repeated once per pool (the demo has three: main, CRM and SN pools).
* **1 minute interval**: this is the interval recommended by Confluent for the Metrics API export endpoint.

Values are resolved by `start_monitoring.sh` (an environment variable wins, otherwise the fallback is used):

| Placeholder | Environment variable | Fallback |
|---|---|---|
| API key / secret | `CONFLUENT_METRICS_API_KEY` / `CONFLUENT_METRICS_API_SECRET` | `CONFLUENT_CLOUD_API_KEY` / `_SECRET` from the environment or `~/.confluent/.env` |
| Kafka cluster | `CONFLUENT_KAFKA_CLUSTER_ID` | `terraform output kafka_id` in `IaC/ccloud` |
| Schema Registry | `CONFLUENT_SCHEMA_REGISTRY_ID` | `terraform output schema_registry_id` |
| Flink compute pools | `CONFLUENT_FLINK_COMPUTE_POOL_IDS` (comma separated) | `terraform output` of `flink_compute_pool_id`, `flink_crm_compute_pool_id`, `flink_sn_compute_pool_id` |

!!! note
    The API key used must have the **MetricsViewer** role on the environment. The script stops with the list of missing values if something cannot be resolved (for example when `IaC/ccloud` has not been applied yet).

Optional overrides: `PROMETHEUS_PORT` (default `9090`), `GRAFANA_PORT` (default `3002`), `GRAFANA_ADMIN_PASSWORD` (default `admin`).

### Grafana

Grafana is fully provisioned, there is nothing to configure by hand:

* **Datasource** (`datasource.yml`): a default Prometheus datasource, uid `sth-c360-prometheus`, queried through the Grafana backend (`proxy`) using `POST`. Apple `container` has no name resolution between containers, so `start_monitoring.sh` writes a generated copy of the file where `http://prometheus:9090` is replaced by the Prometheus container IP.
* **Dashboard provider** (`dashboard.yml`): loads `dashboard.json` from the file system and rescans it every 10 seconds, so edits to the JSON are picked up without a restart. The dashboard is also set as the Grafana home page.

## Grafana dashboard

The **Streamhouse C360 Dashboard** shows the health and cost of the Flink statements that build the data products. It covers the last hour by default.

![](./images/monitoring/grafana_dashboard.png)

### Variables

| Variable | Source | Use |
|---|---|---|
| `compute_pools` | `label_values(compute_pool_id)` | Filters every panel on one or several compute pools |
| `statements` | `label_values(confluent_flink_statement_status, flink_statement_name)` | Filters the statement tables and charts on one or several Flink statements (dbt models) |

### CFU Consumption

A CFU (Confluent Flink Unit) is the unit used to size and bill Flink compute pools.

| Panel | Type | What it shows | Metric |
|---|---|---|---|
| Compute Pools | stat | Number of compute pools reporting metrics | `confluent_flink_compute_pool_utilization_current_cfus` |
| Utilization per Compute Pool | time series | % of the pool limit being used (current CFUs / CFU limit), one line per pool | `..._utilization_current_cfus` ÷ `..._utilization_cfu_limit` |
| Total Current CFUs | stat | CFUs consumed across all pools | `sum(confluent_flink_compute_pool_utilization_current_cfus)` |
| Total CFU Capacity | stat | Sum of the CFU limits of all pools | `sum(confluent_flink_compute_pool_utilization_cfu_limit)` |

A pool close to 100% means new statements may stay pending, or the pool limit must be raised.

### Statement Overview

| Panel | Type | What it shows |
|---|---|---|
| Number of Statements by Status | stat | Count of statements per status (`RUNNING`, `PENDING`, `DEGRADED`, `COMPLETED`, `FAILED`, ...). A `DEGRADED` value of 0 is always displayed, so the tile is never empty |
| List of Non-Terminal Statements | table | Statements that are neither `COMPLETED` nor `FAILED`, i.e. the ones still alive in the pools, filtered by the variables |
| Statements per Status over Time | time series | History of the status counts: shows when a statement started, failed or degraded |

All three are based on `confluent_flink_statement_status`.

### Statement Metrics

Per-statement time series, one line per `flink_statement_name`, used to drill down into a specific dbt model:

| Panel | Metric | How to read it |
|---|---|---|
| CFUs Used per Statement | `confluent_flink_statement_utilization_current_cfus` | Which statements consume the compute pool |
| Messages Behind per Statement | `confluent_flink_pending_records` | Consumer lag of the statement. A value that keeps growing means the statement cannot keep up with its input |
| Messages In per Statement | `confluent_flink_num_records_in` | Records read by the statement |
| Messages Out per Statement | `confluent_flink_num_records_out` | Records emitted by the statement |

This row is collapsed by default in the dashboard: expand it to see the panels.

### Typical demo flow

1. Start with *Number of Statements by Status*: all statements should be `RUNNING`.
2. Check *Utilization per Compute Pool* to show how much of the allocated CFUs the pipeline uses.
3. Select one statement in the `statements` variable and expand *Statement Metrics* to follow its throughput (*Messages In / Out*) and lag (*Messages Behind*) while data is produced by the application.

## Start the container

* Start
    ```sh
    cd IaC/local/monitoring
    ./start_monitoring.sh
    ```

* recreate containers AND wipe data volumes
    ```sh
    ./start_monitoring.sh --reset    

    ./start_monitoring.sh --logs     tail Prometheus and Grafana logs
    ```
* Validate with `container ls`
    ```sh
    ID               IMAGE                             OS     ARCH   STATE    IP               CPUS  MEMORY   STARTED
    c360-grafana     docker.io/grafana/grafana:latest  linux  arm64  running  192.168.65.3/24  4     1024 MB  2026-12-01T21:22:41Z
    c360-prometheus  docker.io/prom/prometheus:latest  linux  arm64  running  192.168.65.2/24  4     1024 MB  2026-12-01T21:22:39Z
    ```

* Stops and removes the local monitoring containers (Grafana, then Prometheus) started by start_monitoring.sh. Data volumes are kept by default:

    ```sh
    ./stop_monitoring.sh
    # SAME AS
    ./start_monitoring.sh --stop     
    # stop and remove containers (volumes kept)
    ```

* Reset the volume
    ```sh
    ./start_monitoring.sh --purge    
    # stop and remove containers, volumes, network
    ```