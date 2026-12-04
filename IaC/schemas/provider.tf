terraform {
  required_version = ">= 1.16.3"

  required_providers {
    confluent = {
      source  = "confluentinc/confluent"
      version = "~> 2.88.0"
    }
  }
}

# Schema Registry resources authenticate with the Schema Registry API key (see
# schema.tf), so the provider itself needs no Cloud API key here.
provider "confluent" {}
