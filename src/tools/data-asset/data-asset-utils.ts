import { BlobServiceClient } from "@azure/storage-blob";

import { getCredential } from "../../credentials";
import type { AzureCtx } from "../types";
import type { ValidatedDataUpload } from "./data-asset-schemas";

export async function nextDataVersion(ctx: AzureCtx, name: string): Promise<string> {
    let highest = 0;

    try {
        for await (const v of ctx.client.dataVersions.list(
            ctx.resourceGroup,
            ctx.workspaceName,
            name,
        )) {
            if (v.name && /^\d+$/.test(v.name)) highest = Math.max(highest, Number(v.name));
        }
    } catch (err) {
        if ((err as { statusCode?: number }).statusCode !== 404) throw err;
    }

    return String(highest + 1);
}

export async function createDataAssetFromUpload(
    ctx: AzureCtx,
    { spec, file }: ValidatedDataUpload,
): Promise<string> {
    const ds = await ctx.client.datastores.get(
        ctx.resourceGroup,
        ctx.workspaceName,
        "workspaceblobstore",
    );
    const { accountName, containerName } = ds.properties as {
        accountName?: string;
        containerName?: string;
    };
    if (!accountName || !containerName)
        throw new Error("Default datastore is not an Azure Blob datastore");

    const version = await nextDataVersion(ctx, spec.name);
    const blobPath = `LocalUpload/agent/${spec.name}/${version}/${file.name}`;
    const blobs = new BlobServiceClient(
        `https://${accountName}.blob.core.windows.net`,
        getCredential(),
    );
    await blobs
        .getContainerClient(containerName)
        .getBlockBlobClient(blobPath)
        .uploadData(file.bytes, { conditions: { ifNoneMatch: "*" } }); // never overwrite

    await ctx.client.dataVersions.createOrUpdate(
        ctx.resourceGroup,
        ctx.workspaceName,
        spec.name,
        version,
        {
            properties: {
                dataType: "uri_file",
                dataUri: `azureml://datastores/workspaceblobstore/paths/${blobPath}`,
                description: spec.description,
                tags: spec.tags,
            },
        },
    );

    return version;
}
