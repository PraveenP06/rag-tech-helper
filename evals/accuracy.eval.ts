import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { goldenSet } from "@/lib/eval/golden-set";
import { buildPdfReport } from "@/lib/eval/report";
import { runGoldenSet, type CaseRun } from "@/lib/eval/run";
import { summarize } from "@/lib/eval/score";
import { answerQuestion, DEFAULT_MIN_SCORE } from "@/lib/rag/answer";
import {
  classifyWithGemini,
  converseWithGemini,
  generateWithGemini,
} from "@/lib/rag/gemini-generator";
import { classifyIntent } from "@/lib/rag/intent";
import { retrieveFromPinecone } from "@/lib/rag/pinecone-retriever";

const DEFAULT_PASS_THRESHOLD = 0.8;
const DEFAULT_PAUSE_BETWEEN_QUESTIONS_MS = 5000;
const OUTPUT_DIRECTORY = path.resolve(process.cwd(), "eval-results");

const passThreshold = Number(process.env.EVAL_PASS_THRESHOLD ?? DEFAULT_PASS_THRESHOLD);
const pauseBetweenQuestionsMs = Number(
  process.env.EVAL_PAUSE_MS ?? DEFAULT_PAUSE_BETWEEN_QUESTIONS_MS,
);

const percent = (value: number): string => `${Math.round(value * 100)}%`;

const formatReport = (runs: readonly CaseRun[]): string => {
  const summary = summarize(runs.map((run) => run.outcome));
  const caseLines = runs.map(({ outcome }) =>
    outcome.passed
      ? `  PASS  ${outcome.caseId}`
      : `  FAIL  ${outcome.caseId}\n${outcome.failures.map((failure) => `          - ${failure}`).join("\n")}`,
  );
  const categoryLines = Object.entries(summary.byCategory).map(
    ([category, totals]) => `  ${category}: ${totals.passed}/${totals.total}`,
  );

  return [
    "",
    "Accuracy eval (live Pinecone + Gemini)",
    ...caseLines,
    "",
    "By category",
    ...categoryLines,
    "",
    `Overall: ${summary.passed}/${summary.total} (${percent(summary.passRate)}), threshold ${percent(passThreshold)}`,
    "",
  ].join("\n");
};

const writeArtifacts = async (runs: readonly CaseRun[]): Promise<void> => {
  const pdf = await buildPdfReport({ runs, generatedAt: new Date(), passThreshold });
  await mkdir(OUTPUT_DIRECTORY, { recursive: true });
  await writeFile(path.join(OUTPUT_DIRECTORY, "accuracy-report.pdf"), pdf);
  await writeFile(
    path.join(OUTPUT_DIRECTORY, "accuracy-results.json"),
    JSON.stringify(runs, null, 2),
  );
  process.stdout.write(`PDF report written to ${path.join(OUTPUT_DIRECTORY, "accuracy-report.pdf")}\n`);
};

describe("chatbot accuracy against the golden set", () => {
  it("meets the pass-rate threshold", async () => {
    const runs = await runGoldenSet({
      cases: goldenSet,
      pauseBetweenCasesMs: pauseBetweenQuestionsMs,
      answer: (question) =>
        answerQuestion({
          question,
          retrieve: retrieveFromPinecone,
          generate: generateWithGemini,
          converse: converseWithGemini,
          classifyIntent: (question) => classifyIntent(question, { llmClassify: classifyWithGemini }),
          minScore: DEFAULT_MIN_SCORE,
        }),
    });

    process.stdout.write(formatReport(runs));
    await writeArtifacts(runs);

    expect(summarize(runs.map((run) => run.outcome)).passRate).toBeGreaterThanOrEqual(passThreshold);
  });
});
