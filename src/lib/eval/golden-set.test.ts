import { describe, expect, it, vi } from "vitest";

import {
  answerQuestion,
  type AnswerQuestionDependencies,
  type RetrievedChunk,
} from "@/lib/rag/answer";

import { goldenCaseSchema, goldenSet, type GoldenCase } from "./golden-set";
import { scoreCase } from "./score";

const chunkFor = (goldenCase: GoldenCase): RetrievedChunk => ({
  id: `${goldenCase.id}#0`,
  score: 0.9,
  text:
    goldenCase.category === "answerable"
      ? `Steps: ${goldenCase.expectedKeywords.join(", ")}.`
      : "unrelated",
  documentId: goldenCase.id,
  title: goldenCase.category === "answerable" ? goldenCase.expectedSourceTitle : "unrelated",
  sourceUrl: "https://example.com/doc",
});

const answerWithFakes = async (goldenCase: GoldenCase) => {
  const chunks: readonly RetrievedChunk[] =
    goldenCase.category === "answerable" ? [chunkFor(goldenCase)] : [];

  const deps = {
    retrieve: vi.fn<AnswerQuestionDependencies["retrieve"]>(async () => chunks),
    generate: vi.fn<AnswerQuestionDependencies["generate"]>(async ({ context }) => context),
    minScore: 0.5,
  };

  return answerQuestion({ question: goldenCase.question, ...deps });
};

describe("golden set", () => {
  it("contains only cases that satisfy the schema", () => {
    goldenSet.forEach((goldenCase) => {
      expect(goldenCaseSchema.safeParse(goldenCase).success, goldenCase.id).toBe(true);
    });
  });

  it("contains the 35 questions the report is graded on", () => {
    expect(goldenSet).toHaveLength(35);
  });

  it("uses a unique id for every case", () => {
    const ids = goldenSet.map((goldenCase) => goldenCase.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("covers every category", () => {
    const categories = new Set(goldenSet.map((goldenCase) => goldenCase.category));

    expect([...categories].sort()).toEqual(
      ["answerable", "emergency", "greeting", "medical", "out-of-scope"],
    );
  });

  it("rejects an answerable case with no expected source or keywords", () => {
    const parsed = goldenCaseSchema.safeParse({ id: "x", category: "answerable", question: "How?" });

    expect(parsed.success).toBe(false);
  });

  it("rejects a question longer than the chat API accepts", () => {
    const parsed = goldenCaseSchema.safeParse({ id: "x", category: "greeting", question: "a".repeat(501) });

    expect(parsed.success).toBe(false);
  });
});

describe("answer routing against the golden set", () => {
  it.each(goldenSet.map((goldenCase) => [goldenCase.id, goldenCase] as const))(
    "%s is handled as its category expects",
    async (_id, goldenCase) => {
      const result = await answerWithFakes(goldenCase);

      expect(scoreCase(goldenCase, result).failures).toEqual([]);
    },
  );
});
