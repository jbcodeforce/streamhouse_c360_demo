# ------------------------------------------------------
# Tableflow API key (used by dbt-confluent)
#
# Tableflow itself is enabled per model by dbt (`config(tableflow={...})`), not by
# Terraform. dbt only needs credentials that can call the Tableflow API: a
# Tableflow-scoped key plus `database_kafka_cluster_id` in the profile, instead of
# a global (cloud-wide) API key. The Flink API key stays in use for statements.
#
# The owning service account needs:
#   - CloudClusterAdmin on the Kafka cluster
#   - DeveloperRead on all Schema Registry subjects
#   - Assigner on all provider integrations (BYOS / custom storage)
# ------------------------------------------------------

resource "confluent_service_account" "tableflow_runner" {
  display_name = "${var.prefix}-tableflow-runner"
  description  = "Owns the Tableflow API key used by dbt to enable Tableflow"
}

resource "confluent_role_binding" "tableflow-runner-cluster-admin" {
  principal   = "User:${confluent_service_account.tableflow_runner.id}"
  role_name   = "CloudClusterAdmin"
  crn_pattern = confluent_kafka_cluster.kcl.rbac_crn
}

resource "confluent_role_binding" "tableflow-runner-sr-read" {
  principal   = "User:${confluent_service_account.tableflow_runner.id}"
  role_name   = "DeveloperRead"
  crn_pattern = "${data.confluent_schema_registry_cluster.sr_essentials.resource_name}/subject=*"
}

resource "confluent_role_binding" "tableflow-runner-provider-integration-assigner" {
  principal   = "User:${confluent_service_account.tableflow_runner.id}"
  role_name   = "Assigner"
  crn_pattern = "${confluent_environment.env.resource_name}/provider-integration=*"
}

resource "confluent_api_key" "tableflow-api-key" {
  display_name = "${var.prefix}-tableflow-api-key"
  description  = "Tableflow API Key used by dbt (tableflow_api_key)"

  owner {
    id          = confluent_service_account.tableflow_runner.id
    api_version = confluent_service_account.tableflow_runner.api_version
    kind        = confluent_service_account.tableflow_runner.kind
  }

  # Tableflow keys are org-level and reference the fixed "tableflow" resource.
  managed_resource {
    id          = "tableflow"
    api_version = "tableflow/v1"
    kind        = "Tableflow"
  }

  depends_on = [
    confluent_role_binding.tableflow-runner-cluster-admin,
    confluent_role_binding.tableflow-runner-sr-read,
    confluent_role_binding.tableflow-runner-provider-integration-assigner,
  ]
}
