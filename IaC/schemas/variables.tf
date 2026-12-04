variable "core_state_path" {
  type        = string
  description = "Path to the IaC/ccloud Terraform state whose Schema Registry endpoint and API key this stack reads"
  default     = "../ccloud/terraform.tfstate"
}

variable "account_events_topic" {
  type        = string
  description = "Topic the Debezium outbox router publishes account lifecycle events to (<aggregate_type>.events). The value subject is <topic>-value."
  default     = "account.events"
}

variable "compatibility_level" {
  type        = string
  description = "Compatibility level enforced on the outbox event subjects"
  default     = "BACKWARD"
}
