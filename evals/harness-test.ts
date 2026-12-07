import { expect, test } from "bun:test";

import { BASE_FIXTURES } from "./harness";

// Offline sanity check (no API key needed): every real tool has a fixture, so a new tool
// added to the factory can't silently fall through an eval without one.
test("every agent tool has an eval fixture", async () => {
    process.env.AZURE_SUBSCRIPTION_ID ??= "x";
    process.env.AZURE_RESOURCE_GROUP ??= "x";
    process.env.AZURE_WORKSPACE_NAME ??= "x";
    process.env.GEMINI_API_KEY ??= "x";
    process.env.API_KEY ??= "x".repeat(20);
    const { createAllTools } = await import("../src/tools/toolFactory");
    const tools = Object.keys(createAllTools({ azureCtx: {} as any, uploads: {} }));
    expect(Object.keys(BASE_FIXTURES).sort()).toEqual(tools.sort());
});

