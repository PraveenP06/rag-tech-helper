import { describe, expect, it } from "vitest";

import { NOT_SURE_MESSAGE, type AnswerQuestionResult } from "@/lib/rag/answer";

import type { GoldenCase } from "./golden-set";
import { runGoldenSet } from "./run";

const greetingCase: GoldenCase = { id: "g-1", category: "greeting", question: "Hello" };
const outOfScopeCase: GoldenCase = { id: "o-1", category: "out-of-scope", question: "Capital of Australia?" };

const notSure: AnswerQuestionResult = { grounded: false, answer: NOT_SURE_MESSAGE, sources: [] };

describe("runGoldenSet", () => {
  it("asks every question in order and scores each answer", async () => {
    const asked: string[] = [];

    const runs = await runGoldenSet({
      cases: [greetingCase, outOfScopeCase],
      answer: async (question) => {
        asked.push(question);
        return notSure;
      },
    });

    expect(asked).toEqual(["Hello", "Capital of Australia?"]);
    expect(runs.map((run) => [run.goldenCase.id, run.outcome.passed])).toEqual([
      ["g-1", false],
      ["o-1", true],
    ]);
    expect(runs[1]?.result).toEqual(notSure);
  });

  it("records a failed run instead of throwing when answering a question fails", async () => {
    const runs = await runGoldenSet({
      cases: [outOfScopeCase],
      answer: async () => {
        throw new Error("Pinecone is down");
      },
    });

    expect(runs).toHaveLength(1);
    expect(runs[0]?.result).toBeUndefined();
    expect(runs[0]?.outcome).toEqual({
      caseId: "o-1",
      category: "out-of-scope",
      passed: false,
      failures: ["request failed: Pinecone is down"],
    });
  });

  it("waits between questions but not before the first or after the last", async () => {
    const pauses: number[] = [];

    await runGoldenSet({
      cases: [greetingCase, outOfScopeCase, greetingCase],
      answer: async () => notSure,
      pauseBetweenCasesMs: 4000,
      sleep: async (milliseconds) => {
        pauses.push(milliseconds);
      },
    });

    expect(pauses).toEqual([4000, 4000]);
  });

  it("does not wait when no pause is requested", async () => {
    const pauses: number[] = [];

    await runGoldenSet({
      cases: [greetingCase, outOfScopeCase],
      answer: async () => notSure,
      sleep: async (milliseconds) => {
        pauses.push(milliseconds);
      },
    });

    expect(pauses).toEqual([]);
  });

  it("returns no runs for an empty set", async () => {
    expect(await runGoldenSet({ cases: [], answer: async () => notSure })).toEqual([]);
  });
});
