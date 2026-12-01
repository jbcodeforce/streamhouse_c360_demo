# Template rendered by ../start_monitoring.sh into prometheus.yml (gitignored,
# contains the API secret). Do not edit prometheus.yml: change this file.
#
# Placeholders (values come from env vars, else from `terraform output` in IaC/ccloud):
#   ${CONFLUENT_METRICS_API_KEY} / ${CONFLUENT_METRICS_API_SECRET}
#   ${CONFLUENT_KAFKA_CLUSTER_ID}      <- terraform output kafka_id
#   ${CONFLUENT_SCHEMA_REGISTRY_ID}    <- terraform output schema_registry_id
#   ${CONFLUENT_FLINK_COMPUTE_POOL_IDS} (comma-separated; the line using it is
#       repeated once per pool) <- terraform outputs flink_compute_pool_id,
#       flink_crm_compute_pool_id, flink_sn_compute_pool_id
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
      "resource.kafka.id":
        - ${CONFLUENT_KAFKA_CLUSTER_ID}
      "resource.schema_registry.id":
        - ${CONFLUENT_SCHEMA_REGISTRY_ID}
      "resource.compute_pool.id":
        - ${CONFLUENT_FLINK_COMPUTE_POOL_IDS}
