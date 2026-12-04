################################################################################
# Outbox event schemas
#
# The backend writes Avro-encoded account lifecycle events to the outbox_events
# table (apps/backend/outbox.py) using the LATEST version registered here, and
# Debezium's outbox.EventRouter publishes them unchanged to account.events.
# Terraform owns the schema, so a change is a reviewed, versioned release:
# edit the .avsc, apply, and the backend picks the new version up on restart.
#
# Subject naming follows TopicNameStrategy: <topic>-value. The Kafka key is the
# plain-string account_id, so there is no key subject.
################################################################################

resource "confluent_schema" "account_events_value" {
  schema_registry_cluster {
    id = local.schema_registry_id
  }
  rest_endpoint = local.schema_registry_rest_endpoint

  subject_name = "${var.account_events_topic}-value"
  format       = "AVRO"
  schema       = file("${path.module}/account.events-value.avsc")

  credentials {
    key    = local.schema_registry_api_key_id
    secret = local.schema_registry_api_secret
  }

  # Registering a new version must not delete the previous one.
  hard_delete = false
}

resource "confluent_subject_config" "account_events_value" {
  schema_registry_cluster {
    id = local.schema_registry_id
  }
  rest_endpoint = local.schema_registry_rest_endpoint

  subject_name        = confluent_schema.account_events_value.subject_name
  compatibility_level = var.compatibility_level

  credentials {
    key    = local.schema_registry_api_key_id
    secret = local.schema_registry_api_secret
  }
}
