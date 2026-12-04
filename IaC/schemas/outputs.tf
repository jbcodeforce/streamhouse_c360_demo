output "account_events_subject" {
  description = "Schema Registry subject of the account lifecycle events"
  value       = confluent_schema.account_events_value.subject_name
}

output "account_events_schema_id" {
  description = "Schema id of the latest registered account event schema"
  value       = confluent_schema.account_events_value.schema_identifier
}
