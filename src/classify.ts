import { type LanguageModel, Output, generateText } from "ai";
import { z } from "zod";

export const INTENTS = [
    "LOOKUP_ASSETS",
    "LOOKUP_COMPUTE",
    "JOBS",
    "CREATE_COMPUTE",
    "CREATE_DATA_ASSET",
    "OTHER",
];

export type Intent = (typeof INTENTS)[number];

const READ_TOOLS = [
    "listDataAssets",
    "getLatestDataAsset",
    "listModelAssets",
    "getLatestModelAsset",
    "findSimilarAssets",
    "listComputes",
    "getComputeStatus",
    "listJobs",
    "getJobStatus",
];

export const TOOLS_BY_INTENT: Record<Intent, string[]> = {
    LOOKUP_ASSETS: [
        "listDataAssets",
        "getLatestDataAsset",
        "listModelAssets",
        "getLatestModelAsset",
        "findSimilarAssets",
    ],
    LOOKUP_COMPUTE: ["listComputes", "getComputeStatus"],
    JOBS: ["listJobs", "getJobStatus", "getComputeStatus"],
    CREATE_COMPUTE: [
        "validateSpec",
        "checkComputeName",
        "assessComputeReuse",
        "checkComputeQuota",
        "renameComputeInSpec",
        "createComputeFromSpec",
        "getComputeStatus",
    ],
    CREATE_DATA_ASSET: ["validateSpec", "findSimilarAssets", "createDataAssetFromSpec"],
    OTHER: READ_TOOLS,
};
// Classify the intent of the question and free up 1 or more intents worth of tools
export async function classifyIntent(model: LanguageModel, prompt: string): Promise<Intent[]> {
    const { output } = await generateText({
        model,
        output: Output.object({
            schema: z.object({
                intents: z.array(z.enum(INTENTS)),
            }),
        }),
        instructions: `
        Classify the request about an Azure ML workspace.
            LOOKUP_ASSETS: list or inspect model or data assets and versions.
            LOOKUP_COMPUTE: list or inspect compute clusters.
            JOBS: job status, failures, history.
            CREATE_COMPUTE: the user asks to create a compute cluster (usually with an attached spec).
            CREATE_DATA_ASSET: the user asks to register or create a data asset (attached spec and data file).
            OTHER: anything else or unclear.`,
        prompt,
    });

    return output.intents;
}

export function getToolsForIntents(intents: Intent[]): string[] {
    const tools = new Set<string>();

    for (const intent of intents) {
        const intentTools = TOOLS_BY_INTENT[intent] ?? [];

        intentTools.forEach((tool) => tools.add(tool));
    }

    return [...tools];
}
