import { type LanguageModel, type ToolSet, generateText, stepCountIs } from "ai";

import { calculateTokenCost } from "../cost";
import { buildSystemPrompt } from "./system-prompt";

export const AGENT_MODEL_ID = "gemini-3.5-flash-lite";
export const MAX_AGENT_STEPS = 20;

interface RunAgentArgs<TOOLS extends ToolSet> {
    model: LanguageModel;
    tools: TOOLS;
    prompt: string;
    allowed?: Array<keyof TOOLS & string>; // omit to enable every tool
}

export async function runAgent<TOOLS extends ToolSet>({
    model,
    tools,
    prompt,
    allowed,
}: RunAgentArgs<TOOLS>) {
    const result = await generateText({
        model,
        instructions: buildSystemPrompt("oneShot"),
        prompt,
        tools,
        activeTools: allowed,
        maxRetries: 3,
        stopWhen: stepCountIs(MAX_AGENT_STEPS),
    });

    return {
        answer: result.text,
        finishReason: result.finishReason,
        toolCalls: result.steps.flatMap((s) =>
            s.toolCalls.map((t) => ({ name: t.toolName, input: t.input })),
        ),
        totalRunCost: calculateTokenCost(
            result.usage["inputTokens"] ?? 0,
            result.usage["outputTokens"] ?? 0,
        ),
        stepLength: result.steps.length,
    };
}
