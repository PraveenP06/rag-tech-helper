import type { AnswerQuestionResult } from "@/lib/rag/answer";

import type { GoldenCase } from "./golden-set";
import { scoreCase, type CaseOutcome } from "./score";

export type CaseRun = {
  readonly goldenCase: GoldenCase;
  readonly result: AnswerQuestionResult | undefined;
  readonly outcome: CaseOutcome;
};

export type RunGoldenSetInput = {
  readonly cases: readonly GoldenCase[];
  readonly answer: (question: string) => Promise<AnswerQuestionResult>;
  readonly pauseBetweenCasesMs?: number;
  readonly sleep?: (milliseconds: number) => Promise<void>;
};

const realSleep = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : "unknown error";

const runCase = async (
  goldenCase: GoldenCase,
  answer: RunGoldenSetInput["answer"],
): Promise<CaseRun> => {
  try {
    const result = await answer(goldenCase.question);
    return { goldenCase, result, outcome: scoreCase(goldenCase, result) };
  } catch (error: unknown) {
    return {
      goldenCase,
      result: undefined,
      outcome: {
        caseId: goldenCase.id,
        category: goldenCase.category,
        passed: false,
        failures: [`request failed: ${errorMessage(error)}`],
      },
    };
  }
};

export const runGoldenSet = ({
  cases,
  answer,
  pauseBetweenCasesMs = 0,
  sleep = realSleep,
}: RunGoldenSetInput): Promise<readonly CaseRun[]> =>
  cases.reduce<Promise<readonly CaseRun[]>>(async (previous, goldenCase, index) => {
    const runsSoFar = await previous;
    if (index > 0 && pauseBetweenCasesMs > 0) {
      await sleep(pauseBetweenCasesMs);
    }
    return [...runsSoFar, await runCase(goldenCase, answer)];
  }, Promise.resolve([]));
