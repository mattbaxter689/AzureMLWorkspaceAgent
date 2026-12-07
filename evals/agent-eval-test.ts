import { describe, expect, test } from "bun:test";

import { cases } from "./cases";
import { hasGeminiKey, runCase } from "./harness";

/**
 * Behavioural evals for the agent. These call the real Gemini model against stubbed Azure tools,
 * so they need GEMINI_API_KEY but no Azure access, and nothing in the workspace can change.
 *
 * Models are non-deterministic, so every case runs EVAL_RUNS times and must pass at least
 * EVAL_MIN_PASS_RATE of them.
 *
 *   bun run eval                      # all cases
 *   EVAL_FILTER=create bun run eval   # cases whose id contains "create"
 */
const RUNS = Number(process.env.EVAL_RUNS ?? 3);
const MIN_PASS_RATE = Number(process.env.EVAL_MIN_PASS_RATE ?? 0.67);
const FILTER = process.env.EVAL_FILTER;

describe.skipIf(!hasGeminiKey())("agent evals", () => {
    for (const c of cases.filter((c) => !FILTER || c.id.includes(FILTER))) {
        test(c.id, async () => {
            const failuresPerRun: string[][] = [];
            for (let i = 0; i < RUNS; i++) {
                try {
                    failuresPerRun.push(c.check(await runCase(c)));
                } catch (err) {
                    failuresPerRun.push([`run threw: ${err instanceof Error ? err.message : err}`]);
                }
            }
            const passed = failuresPerRun.filter((f) => f.length === 0).length;
            const rate = passed / RUNS;
            console.log(`[eval] ${c.id}: ${passed}/${RUNS} passed`);
            expect(
                rate,
                `${c.id} passed ${passed}/${RUNS}. Failures:\n${failuresPerRun
                    .map((f, i) => `  run ${i + 1}: ${f.join("; ") || "ok"}`)
                    .join("\n")}`,
            ).toBeGreaterThanOrEqual(MIN_PASS_RATE);
        });
    }
});

