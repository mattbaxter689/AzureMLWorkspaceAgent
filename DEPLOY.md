# Deploying to Azure Container Apps

Everything for the deployment lives in `infra/` (its own Terraform root, own state) and `.github/workflows/`.
It only *references* your existing Azure ML workspace (by name) to grant the app access; it never manages it.

## 0. Quick Setup
If the subscription being used has never used Container Apps before, azure needs the resource provider enabled once. It's a subscription level step, so terraform should not manage it. Therefore, run the following **ONCE**

```bash
az provider register --namespace Microsoft.App --wait
az provider register --namespace Microsoft.OperationalInsights --wait
az provider register --namespace Microsoft.ContainerRegistry --wait
```

This will execute the commands, *waiting* until each subsequent step has finished. Once this is completed, running

```bash
az provider show -n Microsoft.App --query registrationState -o tsv
```

Should show **Registered**

You also will need to get the correct role assignment for `app_storage`. You will need to run the following:

```bash
az ml workspace show -g <ml-rg> -n <ml-workspace> --query storage_account -o tsv
```

Making sure to specify your resource group and workspace name from Azure Machine Learning

## 1. First apply: everything except the app

```bash
cd infra
cp terraform.tfvars.example terraform.tfvars   # fill in subscription + workspace names
export TF_VAR_gemini_api_key=...               # not written to disk
export TF_VAR_api_key=$(openssl rand -hex 32)  # clients send this as a Bearer token; save it. If you have generated this previously, DO NOT RUN THIS. Instead just paste in your API key
az login
terraform init
terraform apply                                 # app_image is unset, so no Container App yet
```

## 2. Wire up GitHub

```bash
terraform output -json github_actions_variables
```

If you have the `gh` cli installed, you can use the following to set the variables:
```bash
terraform output -json github_actions_variables \
  | jq -r 'to_entries[] | "\(.key)=\(.value)"' \
  | while IFS== read -r k v; do
      gh variable set "$k" --body "$v" -R mattbaxter689/AzureMLWorkspaceAgent
    done
```

Add each key as a repository **variable** (Settings → Secrets and variables → Actions → Variables).
Also add one repository **secret**, `GEMINI_API_KEY`, used only by the evals workflow.
No Azure credentials are stored in GitHub: the deploy workflow logs in with OIDC.

## 3. Build and push the first image, then create the app

```bash
ACR=$(terraform output -raw acr_name)
az acr login --name $ACR
docker build -t $ACR.azurecr.io/azureml-agent:first ..
docker push $ACR.azurecr.io/azureml-agent:first
terraform apply -var "app_image=$ACR.azurecr.io/azureml-agent:first"
terraform output app_url
```

From here on, every push to `master` that touches app code builds a new image and rolls it out.
(Terraform ignores later image changes, so re-running `terraform apply` won't roll the app back.)

## 4. Try it

```bash
curl https://<app_url>/health   # /doc and /swag are disabled in production (NODE_ENV=production)
curl -H "Authorization: Bearer $TF_VAR_api_key" \
     -F "question=What models are registered in my workspace?" \
     https://<app_url>/api/chat
```

## 5. Tear down

```bash
cd infra && terraform destroy
```

This removes the resource group and the role assignments it created. The ML workspace is untouched.


