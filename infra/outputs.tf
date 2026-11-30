
output "resource_group" {
  value = azurerm_resource_group.rg.name
}

output "acr_name" {
  value = azurerm_container_registry.acr.name
}

output "acr_login_server" {
  value = azurerm_container_registry.acr.login_server
}

output "container_app_name" {
  value = "ca-${var.app_name}"
}

output "app_url" {
  value = local.create_app ? "https://${azurerm_container_app.agent[0].ingress[0].fqdn}" : null
}

# Set these as GitHub repository *variables* (they are identifiers, not secrets)
output "github_actions_variables" {
  value = {
    AZURE_CLIENT_ID       = azurerm_user_assigned_identity.deploy.client_id
    AZURE_TENANT_ID       = data.azurerm_client_config.current.tenant_id
    AZURE_SUBSCRIPTION_ID = var.subscription_id
    ACR_NAME              = azurerm_container_registry.acr.name
    RESOURCE_GROUP        = azurerm_resource_group.rg.name
    CONTAINER_APP_NAME    = "ca-${var.app_name}"
  }
}

