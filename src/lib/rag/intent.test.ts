import { afterEach, describe, expect, it, vi } from "vitest";
import {
  classifyByRules,
  classifyIntent,
  isIntent,
  LLM_CLASSIFY_TIMEOUT_MS,
  type Intent,
} from "./intent";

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
    expect(classifyByRules(question)).toEqual({
      intent: "howto",
      confident: false,
    });
  });

  it.each([
    [0, ""],
    [3, "   "],
    [5000, "a ".repeat(2500)],
  ])(
    "falls back to howto without throwing for degenerate input (input length %s)",
    (_length, question) => {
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

describe("classifyIntent", () => {
  const unsure = "Tell me about my tablet";

  it("skips the LLM when rules are confident", async () => {
    const llmClassify = vi.fn();
    await expect(
      classifyIntent("How do I make the text bigger?", { llmClassify }),
    ).resolves.toBe("howto");
    expect(llmClassify).not.toHaveBeenCalled();
  });

  it("uses the LLM label when rules are unsure", async () => {
    const llmClassify = vi.fn().mockResolvedValue("explanation");
    await expect(classifyIntent(unsure, { llmClassify })).resolves.toBe(
      "explanation",
    );
    expect(llmClassify).toHaveBeenCalledTimes(1);
    expect(llmClassify).toHaveBeenCalledWith(unsure);
  });

  const silenceWarn = () => vi.spyOn(console, "warn").mockImplementation(() => {});

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("falls back to howto when the LLM returns nothing", async () => {
    const warn = silenceWarn();
    const llmClassify = vi.fn().mockResolvedValue(undefined);
    await expect(classifyIntent(unsure, { llmClassify })).resolves.toBe("howto");
    expect(llmClassify).toHaveBeenCalledOnce();
    expect(warn).not.toHaveBeenCalled();
  });

  it("falls back to howto and warns without the question when the LLM rejects", async () => {
    const warn = silenceWarn();
    const llmClassify = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(classifyIntent(unsure, { llmClassify })).resolves.toBe("howto");
    expect(llmClassify).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain(unsure);
  });

  it("falls back to howto when the LLM returns an unknown label", async () => {
    const warn = silenceWarn();
    const llmClassify = vi.fn().mockResolvedValue("nonsense" as never);
    await expect(classifyIntent(unsure, { llmClassify })).resolves.toBe("howto");
    expect(llmClassify).toHaveBeenCalledOnce();
    expect(warn).not.toHaveBeenCalled();
  });

  it("falls back to howto and warns when the LLM never answers in time", async () => {
    vi.useFakeTimers();
    const warn = silenceWarn();
    const llmClassify = vi.fn().mockReturnValue(new Promise(() => {}));
    const result = classifyIntent(unsure, { llmClassify });
    await vi.advanceTimersByTimeAsync(LLM_CLASSIFY_TIMEOUT_MS);
    await expect(result).resolves.toBe("howto");
    expect(llmClassify).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain(unsure);
  });

  it("does not surface a late rejection after the timeout", async () => {
    vi.useFakeTimers();
    silenceWarn();
    let rejectLate: (error: Error) => void = () => {};
    const llmClassify = vi.fn().mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectLate = reject;
      }),
    );
    const result = classifyIntent(unsure, { llmClassify });
    await vi.advanceTimersByTimeAsync(LLM_CLASSIFY_TIMEOUT_MS);
    await expect(result).resolves.toBe("howto");
    rejectLate(new Error("late"));
    await vi.advanceTimersByTimeAsync(0);
  });

  it("lets a fast LLM answer win and leaves no pending timers", async () => {
    vi.useFakeTimers();
    const llmClassify = vi.fn().mockResolvedValue("creative");
    await expect(classifyIntent(unsure, { llmClassify })).resolves.toBe("creative");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("falls back to howto when no LLM classifier is supplied", async () => {
    await expect(classifyIntent(unsure)).resolves.toBe("howto");
  });
});
