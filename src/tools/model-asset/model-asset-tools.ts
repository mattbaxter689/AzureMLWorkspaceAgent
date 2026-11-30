import { tool } from "ai";
import { z } from "zod";

import type { ToolDeps } from "../types";
import { handleGetLatestModelAsset, handleListModelAssets } from "./model-asset-handlers";
import {
    listModelAssetSchema,
    modelAssetSchema,
} from "./model-asset-schemas";

export const createModelAssetTools = ({ azureCtx }: ToolDeps) => ({
    listModelAssets: tool({
        description:
            "Lists registered model assets in the current workspace. Do not use this for data assets",
        inputSchema: z.object({}),
        outputSchema: listModelAssetSchema,
        execute: () => handleListModelAssets(azureCtx),
    }),

    getLatestModelAsset: tool({
        description:
            "Fetches information for the specified model asset in the current workspace. Do not use this for data assets",
        inputSchema: z.object({
            name: z.string().describe("The name of the model asset"),
        }),
        outputSchema: modelAssetSchema,
        execute: (params) => handleGetLatestModelAsset(azureCtx, params),
    }),
});
