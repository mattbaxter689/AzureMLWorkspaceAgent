variable "subscription_id" {
  type        = string
  description = "Subscription to deploy into (can be the same one that hosts the ML workspace)."
}

variable "location" {
  type        = string
  default     = "canadacentral"
  description = "Region for the Container Apps stack. It does not need to match the ML workspace region."
}

variable "app_name" {
  type    = string
  default = "azureml-agent"
}

# ---- The existing Azure ML workspace (managed elsewhere; only referenced here) ----
variable "workspace_resource_group" {
  type = string
}

variable "workspace_name" {
  type = string
}

variable "workspace_role" {
  type        = string
  default     = "AzureML Data Scientist"
  description = <<-EOT
    Role granted to the app's identity on the workspace. "AzureML Data Scientist" covers reading
    assets/jobs and creating data assets. Compute creation is currently commented out in the code;
    when you enable it, switch this to "Contributor".
  EOT
}

variable "workspace_storage_account_id" {
  type        = string
  default     = null
  description = "Resource ID of the workspace's default storage account. Needed for data-asset uploads (Storage Blob Data Contributor). Null skips the grant."

  validation {
    condition = var.workspace_storage_account_id == null || can(regex(
      "^/subscriptions/[0-9a-fA-F-]{36}/(?i:resourceGroups)/[^/]+/providers/Microsoft\\.Storage/storageAccounts/[^/]+$",
      var.workspace_storage_account_id
    ))
    error_message = "Must be a full storage account resource ID: /subscriptions/<guid>/resourceGroups/<rg>/providers/Microsoft.Storage/storageAccounts/<name>."
  }
}

variable "grant_quota_read" {
  type        = bool
  default     = true
  description = "The compute quota check lists ML usage per region, which needs Reader at subscription scope. Set false to skip (checkComputeQuota will then fail)."
}

# ---- Secrets (sensitive; they end up in Terraform state, which is acceptable for throwaway infra) ----
variable "gemini_api_key" {
  type      = string
  sensitive = true
}

variable "api_key" {
  type        = string
  sensitive   = true
  description = "Bearer token clients must send to /api/*. Generate with: openssl rand -hex 32"
}

# ---- The app ----
variable "app_image" {
  type        = string
  default     = null
  description = <<-EOT
    Full image reference, e.g. "<acr>.azurecr.io/azureml-agent:abc123". Leave null on the first apply:
    that creates everything except the Container App, so you can push an image first (see DEPLOY.md).
  EOT
}

variable "cpu" {
  type    = number
  default = 0.5
}

variable "memory" {
  type    = string
  default = "1Gi"
}

variable "min_replicas" {
  type    = number
  default = 0
}

variable "max_replicas" {
  type    = number
  default = 2
}

# ---- CI ----
variable "github_repo_claim" {
  type        = string
  description = "Repo as it appears in GitHub's OIDC subject: <owner>@<owner_id>/<repo>@<repo_id>"
  default     = "mattbaxter689@58673661/AzureMLWorkspaceAgent@1407487140"
}

variable "github_branch" {
  type    = string
  default = "master"
}

