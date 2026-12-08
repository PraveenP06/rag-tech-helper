import { describe, expect, it } from "vitest";
import { splitAnswerLines } from "./answer-lines";

describe("splitAnswerLines", () => {
  it("keeps a single paragraph as one line", () => {
    expect(splitAnswerLines("Open Settings and tap Display.")).toEqual(["Open Settings and tap Display."]);
  });

  it("splits text on newlines and drops blank lines", () => {
    expect(splitAnswerLines("Try this:\n\n1. Open Settings.\n2. Tap Display.\n")).toEqual([
      "Try this:",
      "1. Open Settings.",
      "2. Tap Display.",
    ]);
  });

  it("puts numbered steps run together on one line onto their own lines", () => {
    expect(splitAnswerLines("1. Open Settings. 2. Tap Display. 3. Choose Text size.")).toEqual([
      "1. Open Settings.",
      "2. Tap Display.",
      "3. Choose Text size.",
    ]);
  });

  it("does not split numbers that are part of a sentence", () => {
    expect(splitAnswerLines("Wait about 2. minutes, then set it to 5 percent.")).toEqual([
      "Wait about 2. minutes, then set it to 5 percent.",
    ]);
  });
});
