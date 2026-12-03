import { describe, expect, it } from "vitest";
import { INTENTS } from "./intent";
import { PROMPTS } from "./prompts";

describe("PROMPTS", () => {
  it("keeps the howto prompt one step per line", () => {
    expect(PROMPTS.howto).toBe(
      "Answer only from the provided context. Use simple plain language for older adults. Give short numbered steps, with each step on its own line. If the context does not answer the question, say you are not sure.",
    );
  });

  it.each(INTENTS)("keeps the %s prompt grounded", (intent) => {
    expect(PROMPTS[intent]).toContain("Answer only from the provided context");
    expect(PROMPTS[intent]).toContain("say you are not sure");
  });

  it("uses a different prompt for every intent", () => {
    expect(new Set(INTENTS.map((intent) => PROMPTS[intent])).size).toBe(INTENTS.length);
  });

  it("makes the creative prompt warm with an analogy and no numbered steps", () => {
    expect(PROMPTS.creative).toMatch(/warm|analogy/i);
    expect(PROMPTS.creative).not.toMatch(/numbered steps/i);
  });
});
