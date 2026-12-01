import { createGoogle } from "@ai-sdk/google";
import type { AzureMachineLearningServicesManagementClient } from "@azure/arm-machinelearning";
import { type StructuredLoggerEnv, structuredLogger } from "@hono/structured-logger";
import { swaggerUI } from "@hono/swagger-ui";
import { OpenAPIHono } from "@hono/zod-openapi";
import { generateText, stepCountIs } from "ai";
import { bodyLimit } from "hono/body-limit";
import { requestId } from 'hono/request-id';
import pino from "pino";

import { gateCreateTools } from "./agent/prepare-step";
import { buildSystemPrompt } from "./agent/system-prompt";
import { classifyIntent, getToolsForIntents } from "./classify";
import { envConfig } from "./config/env-config";
import { getAzureClient } from "./credentials";
import { apiAuth } from "./middleware/auth";
import { chatRoute, getHealthRoute } from "./routes/openapi-routes";
import { createAllTools } from "./tools/toolFactory";
import { describeUploads, readUploads } from "./uploads/uploads";
import { MAX_BODY_BYTES } from "./uploads/uploads";
import { calculateTokenCost } from "./cost";

type AppEnv = StructuredLoggerEnv<pino.Logger> & {
    Variables: {
        azureClient: AzureMachineLearningServicesManagementClient;
    };
};

export const rootLogger = pino();
const app = new OpenAPIHono<AppEnv>();

const google = createGoogle({
    apiKey: envConfig.GEMINI_API_KEY,
});

// implement logger for application
// Use a per request id to identify anything belonging to the same request
app.use(requestId())
app.use(
    structuredLogger({
        createLogger: (c) => rootLogger.child({ requestId: c.var.requestId }),
        onResponse: (logger, c, elapsedMs) => {
            logger.info(
                {
                    method: c.req.method,
                    path: c.req.path,
                    status: c.res.status,
                    elapsedMs,
                },
                "request completed",
            );
        },
    }),
);
app.use("/api/*", apiAuth);
app.use("/api/*", bodyLimit({ maxSize: MAX_BODY_BYTES }));

// create endpoints for application
app.openapi(getHealthRoute, (c) => {
    c.var.logger.info("API healthy");

    return c.json(
        {
            status: "OK",
            timestamp: new Date().toISOString(),
        },
        200,
    );
});

app.openapi(chatRoute, async (c) => {
    const { question, spec, data } = c.req.valid("form");
    const uploads = await readUploads({ spec, data });

    c.var.logger.info("Received chat request");

    // create the context for tools
    const azureCtx = {
        client: getAzureClient(),
        resourceGroup: envConfig.AZURE_RESOURCE_GROUP,
        workspaceName: envConfig.AZURE_WORKSPACE_NAME,
    };

    const prompt = question + describeUploads(uploads);
    const intents = await classifyIntent(google("gemini-3.5-flash-lite"), prompt);
    const allowed = getToolsForIntents(intents);

    c.var.logger.info({ intents, allowed }, "Intent classified. Active tools available");

    // instantiate the tools here
    const tools = createAllTools({ azureCtx, uploads });

    // Still pass all the tools, but restrict what is active in the space
    const result = await generateText({
        model: google("gemini-3.5-flash-lite"),
        instructions: buildSystemPrompt("oneShot"),
        prompt,
        tools,
        activeTools: allowed,
        maxRetries: 3,
        stopWhen: stepCountIs(20),
        // prepareStep: gateCreateTools(Object.keys(tools)),
    });

    c.var.logger.info(
        {
            inputTokenUsage: result.usage["inputTokens"],
            outputTokenUsage: result.usage["outputTokens"],
            totalRunCost: calculateTokenCost(result.usage["inputTokens"] ?? 0, result.usage["outputTokens"] ?? 0),
            steps: result.steps.length,
            finishReason: result.finishReason,
            toolsCalled: result.steps.flatMap((s) => s.toolCalls.map((t) => t.toolName)),
        },
        "Agent execution completed",
    );

    return c.json(
        {
            answer: result.text,
            toolsCalled: result.steps.flatMap((s) => s.toolCalls.map((t) => t.toolName)),
        },
        200,
    );
});

if (process.env.NODE_ENV !== "production") {
    app.openAPIRegistry.registerComponent("securitySchemes", "Bearer", {
        type: "http",
        scheme: "bearer",
    });
}
app.doc("/doc", { openapi: "3.0.0", info: { title: "Azure ML Agent API", version: "1.0.0" } });
app.get("/swag", swaggerUI({ url: "/doc" }));

export default app;
