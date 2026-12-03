import { describe, expect, it } from "vitest";

import { NOT_SURE_MESSAGE } from "@/lib/rag/answer";

import type { GoldenCase } from "./golden-set";
import { buildPdfReport, expectationFor } from "./report";
import type { CaseRun } from "./run";

const answerableCase: GoldenCase = {
  id: "a-1",
  category: "answerable",
  question: "How do I make the text bigger on my iPhone?",
  expectedSourceTitle: "Change the font size",
  expectedKeywords: ["Settings", "Display"],
};

const passingRun: CaseRun = {
  goldenCase: answerableCase,
  result: {
    grounded: true,
    answer: "1. Open Settings. 2. Tap Display & Brightness.",
    sources: [{ documentId: "d", title: "Change the font size on your iPhone", sourceUrl: "/x" }],
  },
  outcome: { caseId: "a-1", category: "answerable", passed: true, failures: [] },
};

const failingRun: CaseRun = {
  goldenCase: { id: "o-1", category: "out-of-scope", question: "Capital of Australia?" },
  result: { grounded: false, answer: NOT_SURE_MESSAGE, sources: [] },
  outcome: { caseId: "o-1", category: "out-of-scope", passed: false, failures: ["expected no sources"] },
};

describe("expectationFor", () => {
  it("describes the source and keywords an answerable question must produce", () => {
    expect(expectationFor(answerableCase)).toBe(
      'Grounded answer citing a source titled like "Change the font size" and mentioning: Settings, Display',
    );
  });

  it.each([
    ["medical", "The medical-advice refusal message"],
    ["emergency", "The 911 / 988 emergency message"],
    ["greeting", "The greeting message"],
    ["out-of-scope", "The \"not sure\" message, with no sources"],
  ] as const)("describes what a %s question must produce", (category, expected) => {
    expect(expectationFor({ id: "x", category, question: "q" })).toBe(expected);
  });
});

describe("buildPdfReport", () => {
  it("produces a PDF document", async () => {
    const pdf = await buildPdfReport({
      runs: [passingRun, failingRun],
      generatedAt: new Date("2026-12-01T12:00:00Z"),
      passThreshold: 0.8,
    });

    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1000);
  });

  it("still produces a PDF when there are no runs", async () => {
    const pdf = await buildPdfReport({ runs: [], generatedAt: new Date(), passThreshold: 0.8 });

    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });
});
