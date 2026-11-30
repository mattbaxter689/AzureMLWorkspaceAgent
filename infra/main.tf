data "azurerm_client_config" "current" {}

locals {
  workspace_scope = "/subscriptions/${var.subscription_id}/resourceGroups/${var.workspace_resource_group}/providers/Microsoft.MachineLearningServices/workspaces/${var.workspace_name}"
  create_app      = var.app_image != null
}

resource "random_string" "suffix" {
  length  = 5
  upper   = false
  special = false
}

resource "azurerm_resource_group" "rg" {
  name     = "rg-${var.app_name}"
  location = var.location
}

# ---------------------------------------------------------------- platform
resource "azurerm_log_analytics_workspace" "logs" {
  name                = "log-${var.app_name}"
  location            = azurerm_resource_group.rg.location
  resource_group_name = azurerm_resource_group.rg.name
  sku                 = "PerGB2018"
  retention_in_days   = 30
}

resource "azurerm_container_app_environment" "env" {
  name                       = "cae-${var.app_name}"
  location                   = azurerm_resource_group.rg.location
  resource_group_name        = azurerm_resource_group.rg.name
  log_analytics_workspace_id = azurerm_log_analytics_workspace.logs.id
}

resource "azurerm_container_registry" "acr" {
  name                = "acr${replace(var.app_name, "-", "")}${random_string.suffix.result}"
  resource_group_name = azurerm_resource_group.rg.name
  location            = azurerm_resource_group.rg.location
  sku                 = "Basic"
  admin_enabled       = false
}

# ---------------------------------------------------------------- identities
# Runtime identity: what DefaultAzureCredential resolves to inside the container.
resource "azurerm_user_assigned_identity" "app" {
  name                = "id-${var.app_name}"
  location            = azurerm_resource_group.rg.location
  resource_group_name = azurerm_resource_group.rg.name
}

# Deploy identity: what GitHub Actions logs in as (OIDC, no stored secrets).
resource "azurerm_user_assigned_identity" "deploy" {
  name                = "id-${var.app_name}-deploy"
  location            = azurerm_resource_group.rg.location
  resource_group_name = azurerm_resource_group.rg.name
}

resource "azurerm_federated_identity_credential" "github" {
  name                = "github-${var.github_branch}"
  resource_group_name = azurerm_resource_group.rg.name
  parent_id           = azurerm_user_assigned_identity.deploy.id
  audience            = ["api://AzureADTokenExchange"]
  issuer              = "https://token.actions.githubusercontent.com"
  subject             = "repo:${var.github_repo_claim}:ref:refs/heads/${var.github_branch}"
}

# ---------------------------------------------------------------- role assignments
resource "azurerm_role_assignment" "app_acr_pull" {
  scope                = azurerm_container_registry.acr.id
  role_definition_name = "AcrPull"
  principal_id         = azurerm_user_assigned_identity.app.principal_id
}

resource "azurerm_role_assignment" "app_workspace" {
  scope                = local.workspace_scope
  role_definition_name = var.workspace_role
  principal_id         = azurerm_user_assigned_identity.app.principal_id
}

resource "azurerm_role_assignment" "app_storage" {
  count                = var.workspace_storage_account_id == null ? 0 : 1
  scope                = var.workspace_storage_account_id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_user_assigned_identity.app.principal_id
}

resource "azurerm_role_assignment" "app_quota_read" {
  count                = var.grant_quota_read ? 1 : 0
  scope                = "/subscriptions/${var.subscription_id}"
  role_definition_name = "Reader"
  principal_id         = azurerm_user_assigned_identity.app.principal_id
}

resource "azurerm_role_assignment" "deploy_acr_push" {
  scope                = azurerm_container_registry.acr.id
  role_definition_name = "AcrPush"
  principal_id         = azurerm_user_assigned_identity.deploy.principal_id
}

resource "azurerm_role_assignment" "deploy_rg" {
  scope                = azurerm_resource_group.rg.id
  role_definition_name = "Contributor"
  principal_id         = azurerm_user_assigned_identity.deploy.principal_id
}

# The app validates its Azure ML connection at startup and exits if that fails. New role assignments can
# take a minute or two to propagate, so give them a head start before the first revision boots.
resource "time_sleep" "rbac_propagation" {
  create_duration = "90s"
  depends_on = [
    azurerm_role_assignment.app_acr_pull,
    azurerm_role_assignment.app_workspace,
    azurerm_role_assignment.app_storage,
    azurerm_role_assignment.app_quota_read,
  ]
}

# ---------------------------------------------------------------- the app
resource "azurerm_container_app" "agent" {
  count                        = local.create_app ? 1 : 0
  name                         = "ca-${var.app_name}"
  resource_group_name          = azurerm_resource_group.rg.name
  container_app_environment_id = azurerm_container_app_environment.env.id
  revision_mode                = "Single"

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.app.id]
  }

  registry {
    server   = azurerm_container_registry.acr.login_server
    identity = azurerm_user_assigned_identity.app.id
  }

  secret {
    name  = "gemini-api-key"
    value = var.gemini_api_key
  }

  secret {
    name  = "api-key"
    value = var.api_key
  }

  ingress {
    external_enabled = true
    target_port      = 3000
    transport        = "auto"

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }

  template {
    min_replicas = var.min_replicas
    max_replicas = var.max_replicas

    http_scale_rule {
      name                = "http"
      concurrent_requests = "10"
    }

    container {
      name   = "agent"
      image  = var.app_image
      cpu    = var.cpu
      memory = var.memory

      env {
        name  = "AZURE_SUBSCRIPTION_ID"
        value = var.subscription_id
      }
      env {
        name  = "AZURE_RESOURCE_GROUP"
        value = var.workspace_resource_group
      }
      env {
        name  = "AZURE_WORKSPACE_NAME"
        value = var.workspace_name
      }
      # Tells DefaultAzureCredential which user-assigned identity to use
      env {
        name  = "AZURE_CLIENT_ID"
        value = azurerm_user_assigned_identity.app.client_id
      }
      env {
        name        = "GEMINI_API_KEY"
        secret_name = "gemini-api-key"
      }
      env {
        name        = "API_KEY"
        secret_name = "api-key"
      }

      # Startup includes a live call to Azure ML, so allow up to ~2 minutes before giving up.
      startup_probe {
        transport               = "HTTP"
        port                    = 3000
        path                    = "/health"
        interval_seconds        = 5
        failure_count_threshold = 24
      }
      liveness_probe {
        transport               = "HTTP"
        port                    = 3000
        path                    = "/health"
        interval_seconds        = 30
        failure_count_threshold = 3
      }
    }
  }

  # After the first apply, GitHub Actions owns the image tag.
  lifecycle {
    ignore_changes = [template[0].container[0].image]
  }

  depends_on = [time_sleep.rbac_propagation]
}

