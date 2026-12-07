// For generating the cost associated with the total agent run
const GEMINI_PRICING = {
    input: 0.3,
    output: 2.5,
};

export function calculateTokenCost(inputTokens: number, outputTokens: number): number {
    const inputCost = (inputTokens / 1_000_000) * GEMINI_PRICING.input;
    const outputCost = (outputTokens / 1_000_000) * GEMINI_PRICING.output;

    return inputCost + outputCost;
}
