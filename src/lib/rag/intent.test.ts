import { describe, expect, it } from "vitest";
import { classifyByRules, isIntent, type Intent } from "./intent";

describe("classifyByRules", () => {
  it.each<[string, Intent]>([
    ["How do I make the text bigger on my phone?", "howto"],
    ["Show me how to turn on Wi-Fi", "howto"],
    ["HOW DO I TURN ON WI-FI?!", "howto"],
    ["How many contacts can I store on my phone?", "factual"],
    ["Which version of iOS do I have?", "factual"],
    ["Can you explain why my screen goes dark?", "explanation"],
    ["What is the difference between Wi-Fi and mobile data?", "explanation"],
    ["Explain Wi-Fi like I'm five using an analogy", "creative"],
  ])("classifies %j as %s with confidence", (question, intent) => {
    expect(classifyByRules(question)).toEqual({ intent, confident: true });
  });

  it.each([
    "wifi",
    "Tell me about my tablet",
    "Why do I need to know how to update?",
  ])("is not confident for %j", (question) => {
    expect(classifyByRules(question).confident).toBe(false);
  });

  it.each(["", "   ", "a ".repeat(2500)])(
    "falls back to howto without throwing for degenerate input (length %#)",
    (question) => {
      expect(classifyByRules(question)).toEqual({
        intent: "howto",
        confident: false,
      });
    },
  );
});

describe("isIntent", () => {
  it("accepts exact intent names only", () => {
    expect(isIntent("howto")).toBe(true);
    expect(isIntent("Howto")).toBe(false);
    expect(isIntent("")).toBe(false);
    expect(isIntent(undefined)).toBe(false);
  });
});
