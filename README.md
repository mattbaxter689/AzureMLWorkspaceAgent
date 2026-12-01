# AzureMLWorkspaceAgent

A TypeScript agent that exposes an HTTP API for asking natural-language questions about an Azure Machine Learning workspace. It uses Google Gemini to interpret requests and select tools that retrieve workspace information or, for supported workflows, create compute clusters and data assets.

## Why this project

I wanted to get more familiar with TypeScript while building something practical: an agent that makes it easier to check on Azure Machine Learning workspace resources without constantly navigating the Azure portal.

## Overview

The application connects to an existing Azure Machine Learning workspace and provides an authenticated API for interacting with it.

At a high level, a request follows this path:

1. A client sends a question to the chat endpoint, optionally attaching a YAML specification and/or a Parquet data file.
2. The API validates the request, reads any attachments, and creates a context containing the Azure ML client and target workspace.
3. The application makes the available tools available to the agent.
4. Google Gemini, through the Vercel AI SDK, interprets the question and calls the tools it needs.
5. The API returns the agent's natural-language answer and the names of the tools it called.

The agent can look up model assets and versions, data assets and versions, compute targets, and jobs. It also has supported creation workflows for a compute cluster from a YAML specification and a data asset from a YAML specification plus a Parquet file. It does not provide general-purpose update, start, stop, or delete operations.

**Example questions**

- "What models are registered in my workspace?"
- "What data assets exist in my workspace, and what are their versions?"
- "Show me the recent jobs running on a particular compute target."

## Tech stack

| Area | Technology |
| --- | --- |
| Runtime | [Bun](https://bun.com) |
| Language | TypeScript |
| HTTP framework | [Hono](https://hono.dev) with `@hono/zod-openapi` |
| Agent / LLM layer | [Vercel AI SDK](https://ai-sdk.dev) (`ai`) |
| LLM provider | Google Gemini |
| Azure access | `@azure/arm-machinelearning`, `@azure/storage-blob`, `@azure/identity` |
| Validation | [Zod](https://zod.dev) |
| Logging | [Pino](https://getpino.io) via `@hono/structured-logger` |
| YAML parsing | `yaml` |
| Task runner | [just](https://github.com/casey/just) (optional. More for local development and ease) |

## Project structure

The repository is organized around the application source, its Azure infrastructure, and its GitHub Actions workflows.

| Path | Purpose |
| --- | --- |
| `src/agent/` | Agent instructions and step-preparation logic |
| `src/config/` | Environment-variable schema and configuration |
| `src/middleware/` | HTTP middleware, including API authentication |
| `src/routes/` | API route definitions and request/response schemas |
| `src/tools/` | Tool implementations, grouped by Azure ML resource or capability |
| `src/uploads/` | Uploaded-file handling, YAML parsing, and validation helpers |
| `src/app.ts` | Hono application setup, middleware, routes, and agent request handling |
| `src/index.ts` | Application bootstrap and HTTP server startup |
| `src/credentials.ts` | Azure identity setup and cached Azure ML client |
| `infra/` | Terraform configuration for the Azure hosting infrastructure |
| `.github/workflows/` | CI, infrastructure validation, and application deployment workflows |
| `Dockerfile` | Production container image definition |
| `DEPLOY.md` | Initial Azure provisioning and deployment setup, followed by the ongoing CI/CD deployment process |

The individual tools are intentionally not listed here. Their implementations and supporting schemas/handlers are grouped under `src/tools/`.

## Prerequisites

- [Bun](https://bun.com) (the Docker image currently uses Bun 1.4)
- An Azure subscription with an existing Azure Machine Learning workspace
- Azure credentials supported by `DefaultAzureCredential` (for local development, `az login` is one option)
- A Google Gemini API key
- An application API key of at least 16 characters
- *(Optional)* [just](https://github.com/casey/just) for the convenience command

The identity used by the application must be authorized to access the target Azure ML workspace and perform the operations you intend to use. Because the application includes resource-creation workflows, do not assume that read-only permissions are sufficient for every use case.

## Getting started

### 1. Clone the repository and install dependencies

```bash
git clone https://github.com/mattbaxter689/AzureMLWorkspaceAgent.git
cd AzureMLWorkspaceAgent
bun install
```

### 2. Generate an application API key

The API uses a shared-secret Bearer token to protect the `/api/*` routes. Generate a strong value, for example:

```bash
openssl rand -hex 32
```

Keep this value available: clients will need to send it in the `Authorization` header.

### 3. Configure environment variables

Copy the example file:

```bash
cp .env.example .env
```

Then set the values in `.env`:

| Variable | Description |
| --- | --- |
| `AZURE_SUBSCRIPTION_ID` | Azure subscription containing the workspace |
| `AZURE_RESOURCE_GROUP` | Resource group containing the Azure ML workspace |
| `AZURE_WORKSPACE_NAME` | Name of the Azure ML workspace |
| `GEMINI_API_KEY` | API key used to access Google Gemini |
| `API_KEY` | Shared-secret API key required by the application's authenticated API routes (minimum 16 characters) |

Do not commit `.env` or share either API key. The application validates these variables during startup.

### 4. Authenticate with Azure

For local development using Azure CLI credentials:

```bash
az login
```

The application uses `DefaultAzureCredential` and checks connectivity to the configured workspace during startup. If that check fails, the server exits rather than starting with an unverified Azure connection.

### 5. Start the application

```bash
bun start
```

Or, if you have `just` installed:

```bash
just run
```

The server listens on port `3000`:

- Health check: `http://localhost:3000/health`
- OpenAPI document: `http://localhost:3000/doc`
- Swagger UI: `http://localhost:3000/swag`

## Using the API

### Health check

The health endpoint does not require the API Bearer token:

```bash
curl http://localhost:3000/health
```

It returns a status and timestamp.

### Chat endpoint

Send a `multipart/form-data` request to `/api/chat`. The `question` field is required; `spec` and `data` are optional file fields.

```bash
curl -X POST http://localhost:3000/api/chat \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -F "question=What models are registered in my workspace?"
```

For workflows that require files, attach the relevant inputs:

- `spec`: a YAML specification (for example, a compute-cluster or data-asset specification)
- `data`: a Parquet file, used with the data-asset creation workflow

The response contains the agent's answer and a `toolsCalled` array listing the tool names invoked during the request.

The upload handling currently limits the YAML specification to 100 KB and the Parquet data file to 50 MB. The overall request body limit is 55 MB.

## Development

Useful commands from `package.json`:

| Command | Description |
| --- | --- |
| `bun install` | Install dependencies |
| `bun start` | Start the server in watch mode |
| `bun run start:prod` | Run the server without watch mode |
| `bun run typecheck` | Run the TypeScript type check |
| `bun run format` | Format TypeScript source files |
| `bun run format:check` | Run the configured Prettier check script |
| `just run` | Start the server with `.env` loaded by `just` |
| `just format` | Run the formatting script |

GitHub Actions also runs formatting and type checks for pushes to `master` and pull requests. Terraform formatting and validation run for pull requests that change files under `infra/`.

## Deployment

The initial Azure setup and the ongoing application deployment process are documented separately in [`DEPLOY.md`](./DEPLOY.md).

That guide covers two stages:

1. **Initial provisioning and first deployment:** use Terraform in `infra/` to provision the hosting resources and supporting configuration, connect GitHub Actions to Azure using OIDC, build and push the first container image, and create the Container App.
2. **Subsequent CI/CD deployments:** after the initial setup is complete, the `deploy` GitHub Actions workflow builds and pushes a new image and updates the Azure Container App when relevant application files are pushed to `master` (or when the workflow is run manually).

The Terraform configuration references the existing Azure ML workspace to grant the application access; it does not create or manage that workspace. See [`DEPLOY.md`](./DEPLOY.md) for the commands, required GitHub repository variables, and teardown instructions.

### Deployment Note:
For now, I have turned off the deploy.yml job, as well as destroyed the current terraform documentation. This is just due to personal development that I do not want this to be something that can be running
all of the time incurring costs, even though we have specified a scale-down approach to the application. With the ongoing cyber attacks, this is just something that makes me feel better about it. 

## Security notes

- Never commit `.env`, API keys, or other credentials.
- Treat the application `API_KEY` as a secret. Requests to `/api/*` must include it as a Bearer token.
- Use least-privilege Azure permissions, but ensure the application's identity has the permissions required for the resource operations you enable. The agent includes compute-cluster and data-asset creation workflows, so a read-only role will not cover all supported operations.
- The deployment workflow uses GitHub Actions OIDC to sign in to Azure; the deployment guide describes the required configuration.
- The agent's instructions restrict it to the configured workspace and tell it not to expose secrets. These application-level instructions should complement, not replace, Azure RBAC and secret-management controls.

## Roadmap

### Currently implementing:
- Introduce toolsets or intent-based tool selection instead of exposing every tool on each request, with appropriate step limits. (small classification of tools beforehand, then separate out tools)
- Investigate job failures more deeply by retrieving relevant error logs. (pull the actual failure logs from the run)

### Investigate more:
Current ideas and follow-up work:

- Improve observability, including structured tool-call logging and request history. (using sqlite and drizzle for ORM)
- Estimate and record model usage costs per request or agent loop.
- Add evals to monitor agent behavior and response consistency.
- Explore compute-cluster similarity checks to help identify reusable resources. (similar to data asset similarity)
- Revisit human approval for compute and data-asset creation. (More of a nice to have at this point in time)

