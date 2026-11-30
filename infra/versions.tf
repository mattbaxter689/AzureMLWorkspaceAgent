terraform {
  required_version = ">= 1.6"

  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 4.0" }
    random  = { source = "hashicorp/random", version = "~> 3.6" }
    time    = { source = "hashicorp/time", version = "~> 0.12" }
  }

  # Local state is fine for infra you plan to tear down. For anything longer-lived,
  # move this to an azurerm backend (storage account) so state isn't tied to one laptop.
}

provider "azurerm" {
  features {}
  subscription_id = var.subscription_id
}

