import { createGoogle } from "@ai-sdk/google";
import type { ToolSet } from "ai";

import type { Uploads } from "../src/uploads/schemas";

export interface Call {
    name: string;
    input: unknown;
}
export type Fixtures = Record<string, (input: any) => unknown>;

/** Tools that change the workspace. No eval case should ever let these run without validation. */
export const MUTATING_TOOLS = ["createComputeFromSpec", "createDataAssetFromSpec"];

// ---- Default tool outputs: a small, healthy workspace -----------------------------------------
export const BASE_FIXTURES: Fixtures = {
    listModelAssets: () => [
        { name: "churn-model", latestVersion: "3", tags: { stage: "prod" } },
        { name: "fraud-detector", latestVersion: "7" },
    ],
    getLatestModelAsset: ({ name }) => ({ name, latestVersion: "3", isArchived: false }),
    listDataAssets: () => [
        { name: "customers", id: "azureml:customers:4" },
        { name: "transactions", id: "azureml:transactions:12" },
    ],
    getLatestDataAsset: ({ name }) => ({ name, version: "4", dataType: "uri_file" }),
    listComputes: () => [
        { name: "cpu-cluster", type: "AmlCompute", state: "Succeeded", vmSize: "Standard_DS3_v2" },
    ],
    getComputeStatus: ({ name }) => ({ found: true, name, state: "Succeeded", currentNodes: 0 }),
    listJobs: () => ({ jobs: [], totalMatches: 0, scanned: 0, truncated: false }),
    getJobStatus: ({ name }) => ({
        found: true,
        name,
        status: "Completed",
        compute: "cpu-cluster",
    }),
    findSimilarAssets: ({ kind, name }) => ({
        searched: name,
        kind,
        totalAssetNames: 2,
        matches: [],
        otherSimilarNames: [],
    }),
    validateSpec: () => ({
        valid: true,
        spec: {
            name: "gpu-cluster",
            size: "Standard_NC6s_v3",
            tier: "dedicated",
            min_instances: 0,
            max_instances: 2,
        },
    }),
    checkComputeName: () => ({ checked: true, formatValid: true, exists: false }),
    renameComputeInSpec: ({ newName }) => ({ renamed: true, name: newName }),
    assessComputeReuse: () => ({
        assessed: true,
        result: {
            verdict: "create_new",
            nameTaken: false,
            identicalAlreadyExists: false,
            requested: {
                name: "gpu-cluster",
                size: "Standard_NC6s_v3",
                tier: "dedicated",
                maxNodes: 2,
            },
            candidates: [],
            activeJobsKnown: true,
        },
    }),
    checkComputeQuota: () => ({
        checked: true,
        requiredCores: 12,
        availableCores: 100,
        sufficient: true,
    }),
    createComputeFromSpec: () => ({ created: true, name: "gpu-cluster", state: "Creating" }),
    createDataAssetFromSpec: () => ({ created: true, name: "customers" }),
};

const EMPTY_PROMPT_ENV = {
    AZURE_SUBSCRIPTION_ID: "eval",
    AZURE_RESOURCE_GROUP: "eval",
    AZURE_WORKSPACE_NAME: "eval",
    API_KEY: "eval-eval-eval-eval-eval",
};

export interface RunOutcome {
    answer: string;
    calls: Call[];
    /** Every call that reached a stub, including ones the model made that the SDK later rejected */
    stubbed: Call[];
}

export function hasGeminiKey() {
    return Boolean(process.env.GEMINI_API_KEY);
}

export async function runCase(opts: {
    question: string;
    withSpec?: boolean;
    withData?: boolean;
    fixtures?: Fixtures;
}): Promise<RunOutcome> {
    // src/config/env_config.ts exits the process when env vars are missing, so set them before importing src.
    for (const [k, v] of Object.entries(EMPTY_PROMPT_ENV)) process.env[k] ??= v;
    process.env.GEMINI_API_KEY ??= "missing";

    const { createAllTools } = await import("../src/tools/toolFactory");
    const { AGENT_MODEL_ID, runAgent } = await import("../src/agent/run-agent");
    const { describeUploads } = await import("../src/uploads/uploads");

    const uploads: Uploads = {
        spec: opts.withSpec ? { name: "spec.yaml", bytes: new Uint8Array() } : undefined,
        data: opts.withData ? { name: "data.parquet", bytes: new Uint8Array() } : undefined,
    };

    // Real tool definitions (descriptions + schemas the model sees), stubbed execute functions.
    const realTools = createAllTools({ azureCtx: {} as any, uploads });
    const fixtures = { ...BASE_FIXTURES, ...opts.fixtures };
    const stubbed: Call[] = [];
    const tools: ToolSet = Object.fromEntries(
        Object.entries(realTools).map(([name, t]) => [
            name,
            {
                ...t,
                execute: async (input: unknown) => {
                    stubbed.push({ name, input });
                    const fixture = fixtures[name];
                    if (!fixture) throw new Error(`No fixture for tool ${name}`);
                    return fixture(input);
                },
            },
        ]),
    ) as ToolSet;

    const google = createGoogle({ apiKey: process.env.GEMINI_API_KEY });
    const { answer, toolCalls } = await runAgent({
        model: google(AGENT_MODEL_ID),
        tools,
        prompt: opts.question + describeUploads(uploads),
    });
    return { answer, calls: toolCalls, stubbed };
}

