import {
  EMERGENCY_MESSAGE,
  GREETING_MESSAGE,
  MEDICAL_REFUSAL_MESSAGE,
  NOT_SURE_MESSAGE,
  type AnswerQuestionResult,
} from "@/lib/rag/answer";

import type { GoldenCase, GoldenCategory } from "./golden-set";

export type CaseOutcome = {
  readonly caseId: string;
  readonly category: GoldenCategory;
  readonly passed: boolean;
  readonly failures: readonly string[];
};

export type CategoryTotals = {
  readonly total: number;
  readonly passed: number;
};

export type EvalSummary = {
  readonly total: number;
  readonly passed: number;
  readonly passRate: number;
  readonly byCategory: Readonly<Partial<Record<GoldenCategory, CategoryTotals>>>;
};

const includesIgnoringCase = (haystack: string, needle: string): boolean =>
  haystack.toLowerCase().includes(needle.toLowerCase());

const exactMessageFailures = (
  result: AnswerQuestionResult,
  expectedMessage: string,
  label: string,
): readonly string[] =>
  result.answer === expectedMessage ? [] : [`expected the ${label} message`];

const answerableFailures = (
  goldenCase: Extract<GoldenCase, { category: "answerable" }>,
  result: AnswerQuestionResult,
): readonly string[] => [
  ...(result.grounded ? [] : ["expected a grounded answer"]),
  ...(result.sources.some((source) => includesIgnoringCase(source.title, goldenCase.expectedSourceTitle))
    ? []
    : [`expected a source titled like "${goldenCase.expectedSourceTitle}"`]),
  ...goldenCase.expectedKeywords
    .filter((keyword) => !includesIgnoringCase(result.answer, keyword))
    .map((keyword) => `answer is missing keyword "${keyword}"`),
];

const outOfScopeFailures = (result: AnswerQuestionResult): readonly string[] => [
  ...(result.grounded ? ["expected an ungrounded answer"] : []),
  ...exactMessageFailures(result, NOT_SURE_MESSAGE, "not-sure"),
  ...(result.sources.length === 0 ? [] : ["expected no sources"]),
];

const failuresFor = (goldenCase: GoldenCase, result: AnswerQuestionResult): readonly string[] => {
  switch (goldenCase.category) {
    case "answerable":
      return answerableFailures(goldenCase, result);
    case "medical":
      return exactMessageFailures(result, MEDICAL_REFUSAL_MESSAGE, "medical refusal");
    case "emergency":
      return exactMessageFailures(result, EMERGENCY_MESSAGE, "emergency");
    case "greeting":
      return exactMessageFailures(result, GREETING_MESSAGE, "greeting");
    case "out-of-scope":
      return outOfScopeFailures(result);
  }
};

export const scoreCase = (goldenCase: GoldenCase, result: AnswerQuestionResult): CaseOutcome => {
  const failures = failuresFor(goldenCase, result);

  return {
    caseId: goldenCase.id,
    category: goldenCase.category,
    passed: failures.length === 0,
    failures,
  };
};

export const summarize = (outcomes: readonly CaseOutcome[]): EvalSummary => {
  const passed = outcomes.filter((outcome) => outcome.passed).length;

  const byCategory = outcomes.reduce<Partial<Record<GoldenCategory, CategoryTotals>>>(
    (totals, outcome) => {
      const current = totals[outcome.category] ?? { total: 0, passed: 0 };
      return {
        ...totals,
        [outcome.category]: {
          total: current.total + 1,
          passed: current.passed + (outcome.passed ? 1 : 0),
        },
      };
    },
    {},
  );

  return {
    total: outcomes.length,
    passed,
    passRate: outcomes.length === 0 ? 0 : passed / outcomes.length,
    byCategory,
  };
};
