# Schema Registry coordinates come from the IaC/ccloud stack (same
# terraform_remote_state pattern as IaC/connector and IaC/rtce).
data "terraform_remote_state" "core" {
  backend = "local"
  config = {
    path = var.core_state_path
  }
}

locals {
  schema_registry_id            = data.terraform_remote_state.core.outputs.schema_registry_id
  schema_registry_rest_endpoint = data.terraform_remote_state.core.outputs.schema_registry_rest_endpoint
  schema_registry_api_key_id    = data.terraform_remote_state.core.outputs.schema_registry_api_key_id
  schema_registry_api_secret    = data.terraform_remote_state.core.outputs.schema_registry_api_key_secret
}
