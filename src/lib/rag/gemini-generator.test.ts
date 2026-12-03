import { beforeEach, describe, expect, it, vi } from "vitest";

const googleMocks = vi.hoisted(() => ({
  generateText: vi.fn(),
  model: vi.fn(),
  createGoogle: vi.fn(),
  modelValue: { id: "mock-model" },
}));

vi.mock("ai", () => ({ generateText: googleMocks.generateText }));
vi.mock("@ai-sdk/google", () => ({ createGoogleGenerativeAI: googleMocks.createGoogle }));

import { classifyWithGemini, converseWithGemini, generateWithGemini } from "./gemini-generator";
import { translateWithGemini } from "./gemini-generator";
import { MEDICAL_REFUSAL_MESSAGE } from "./answer";

describe("generateWithGemini", () => {
  beforeEach(() => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-key";
    delete process.env.GEMINI_MODEL;
    googleMocks.generateText.mockReset();
    googleMocks.model.mockReset();
    googleMocks.createGoogle.mockReset();
    googleMocks.model.mockReturnValue(googleMocks.modelValue);
    googleMocks.createGoogle.mockReturnValue(googleMocks.model);
  });

  it("uses the primary Gemini model through the AI SDK", async () => {
    googleMocks.generateText.mockResolvedValue({ text: "1. Open Settings." });

    await expect(
      generateWithGemini({
        system: "Stay grounded.",
        context: "Open Settings.",
        question: "How do I open settings?",
      }),
    ).resolves.toBe("1. Open Settings.");

    expect(googleMocks.createGoogle).toHaveBeenCalledWith({ apiKey: "test-key" });
    expect(googleMocks.model).toHaveBeenCalledTimes(1);
    expect(googleMocks.model).toHaveBeenCalledWith("gemini-3.1-flash-lite");
    expect(googleMocks.generateText).toHaveBeenCalledWith({
      model: googleMocks.modelValue,
      system: "Stay grounded.",
      prompt: "Context:\nOpen Settings.\n\nQuestion:\nHow do I open settings?",
      maxRetries: 1,
    });
  });

  it("uses the next model after transient 503 errors, but not non-transient errors", async () => {
    googleMocks.generateText
      .mockRejectedValueOnce(Object.assign(new Error("high demand"), { status: 503 }))
      .mockResolvedValueOnce({ text: "Try again shortly." });

    await expect(
      generateWithGemini({ system: "system", context: "context", question: "question" }),
    ).resolves.toBe("Try again shortly.");

    expect(googleMocks.model).toHaveBeenNthCalledWith(1, "gemini-3.1-flash-lite");
    expect(googleMocks.model).toHaveBeenNthCalledWith(2, "gemini-3.6-flash");
  });

  it("tries GEMINI_MODEL before the default fallback chain", async () => {
    process.env.GEMINI_MODEL = "gemini-custom";
    googleMocks.generateText
      .mockRejectedValueOnce(Object.assign(new Error("other side closed"), { cause: "socket" }))
      .mockResolvedValueOnce({ text: "Fallback answer." });

    await expect(
      generateWithGemini({ system: "system", context: "context", question: "question" }),
    ).resolves.toBe("Fallback answer.");

    expect(googleMocks.model.mock.calls.map(([model]) => model)).toEqual([
      "gemini-custom",
      "gemini-3.1-flash-lite",
    ]);
  });

  it("does not fall back after an authentication error", async () => {
    googleMocks.generateText.mockRejectedValue(Object.assign(new Error("unauthorized"), { status: 401 }));

    await expect(
      generateWithGemini({ system: "system", context: "context", question: "question" }),
    ).rejects.toThrow("unauthorized");

    expect(googleMocks.model).toHaveBeenCalledTimes(1);
    expect(googleMocks.generateText).toHaveBeenCalledTimes(1);
  });

  it("fails clearly when the Google API key is missing", async () => {
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;

    await expect(
      generateWithGemini({ system: "system", context: "context", question: "question" }),
    ).rejects.toThrow("GOOGLE_GENERATIVE_AI_API_KEY is required");

    expect(googleMocks.model).not.toHaveBeenCalled();
    expect(googleMocks.generateText).not.toHaveBeenCalled();
  });

  it("throws a generic error when every model fails", async () => {
    googleMocks.generateText.mockRejectedValue(Object.assign(new Error("high demand"), { status: 503 }));

    await expect(
      generateWithGemini({ system: "system", context: "context", question: "question" }),
    ).rejects.toThrow("Unable to generate an answer with Gemini.");

    expect(googleMocks.model).toHaveBeenCalledTimes(2);
  });
});

describe("converseWithGemini", () => {
  beforeEach(() => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-key";
    delete process.env.GEMINI_MODEL;
    googleMocks.generateText.mockReset();
    googleMocks.model.mockReset();
    googleMocks.createGoogle.mockReset();
    googleMocks.model.mockReturnValue(googleMocks.modelValue);
    googleMocks.createGoogle.mockReturnValue(googleMocks.model);
  });

  it("uses Gemini to reply to conversational messages", async () => {
    googleMocks.generateText.mockResolvedValue({ text: "  You’re welcome. What tech question can I help with?  " });

    await expect(converseWithGemini("thanks!")).resolves.toBe(
      "You’re welcome. What tech question can I help with?",
    );

    expect(googleMocks.createGoogle).toHaveBeenCalledWith({ apiKey: "test-key" });
    expect(googleMocks.model).toHaveBeenCalledWith("gemini-3.1-flash-lite");
    expect(googleMocks.generateText).toHaveBeenCalledWith({
      model: googleMocks.modelValue,
      system: expect.stringMatching(/friendly assistant/i),
      prompt: "thanks!",
      maxRetries: 1,
    });
  });

  it.each(["", "  ", "not_conversation", "NOT_CONVERSATION"]) (
    "returns undefined when Gemini identifies a non-conversational message: %s",
    async (text) => {
      googleMocks.generateText.mockResolvedValue({ text });

      await expect(converseWithGemini("How do I call someone?")).resolves.toBeUndefined();
    },
  );

  it.each(["MEDICAL", "  medical  "])(
    "returns the medical refusal when Gemini identifies a medical message: %s",
    async (text) => {
      googleMocks.generateText.mockResolvedValue({ text });

      await expect(converseWithGemini("Can I take this medicine?")).resolves.toBe(
        MEDICAL_REFUSAL_MESSAGE,
      );

      expect(googleMocks.generateText).toHaveBeenCalledWith(
        expect.objectContaining({ system: expect.stringMatching(/reply with exactly medical/i) }),
      );
    },
  );

  it("uses the fallback model after a transient error", async () => {
    googleMocks.generateText
      .mockRejectedValueOnce(Object.assign(new Error("high demand"), { status: 503 }))
      .mockResolvedValueOnce({ text: "Goodbye! Ask me a tech question anytime." });

    await expect(converseWithGemini("goodbye")).resolves.toBe(
      "Goodbye! Ask me a tech question anytime.",
    );

    expect(googleMocks.model).toHaveBeenNthCalledWith(1, "gemini-3.1-flash-lite");
    expect(googleMocks.model).toHaveBeenNthCalledWith(2, "gemini-3.6-flash");
  });
});

describe("classifyWithGemini", () => {
  beforeEach(() => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-key";
    delete process.env.GEMINI_MODEL;
    googleMocks.generateText.mockReset();
    googleMocks.model.mockReset();
    googleMocks.createGoogle.mockReset();
    googleMocks.model.mockReturnValue(googleMocks.modelValue);
    googleMocks.createGoogle.mockReturnValue(googleMocks.model);
  });

  it("returns the label and names all four intents in the system prompt", async () => {
    googleMocks.generateText.mockResolvedValue({ text: "explanation" });

    await expect(classifyWithGemini("Why is my phone slow?")).resolves.toBe("explanation");

    const call = googleMocks.generateText.mock.calls[0][0] as { system: string; prompt: string };
    for (const label of ["howto", "factual", "explanation", "creative"]) {
      expect(call.system).toContain(label);
    }
    expect(call.system).toContain("analogy");
    expect(call.prompt).toBe("Why is my phone slow?");
  });

  it.each([
    ["Explanation.", "explanation"],
    [" FACTUAL \n", "factual"],
  ])("normalizes the reply %j", async (text, expected) => {
    googleMocks.generateText.mockResolvedValue({ text });

    await expect(classifyWithGemini("q")).resolves.toBe(expected);
  });

  it.each(["I think it's factual, maybe", ""])("returns undefined for %j", async (text) => {
    googleMocks.generateText.mockResolvedValue({ text });

    await expect(classifyWithGemini("q")).resolves.toBeUndefined();
  });

  it("propagates non-transient errors", async () => {
    googleMocks.generateText.mockRejectedValue(Object.assign(new Error("unauthorized"), { status: 401 }));

    await expect(classifyWithGemini("q")).rejects.toThrow("unauthorized");
  });
});

describe("translateWithGemini", () => {
  beforeEach(() => {
    process.env.GOOGLE_GENERATIVE_AI_API_KEY = "test-key";
    delete process.env.GEMINI_MODEL;
    googleMocks.generateText.mockReset();
    googleMocks.model.mockReset();
    googleMocks.createGoogle.mockReset();
    googleMocks.model.mockReturnValue(googleMocks.modelValue);
    googleMocks.createGoogle.mockReturnValue(googleMocks.model);
  });

  it("translates only the final answer into the requested language", async () => {
    googleMocks.generateText.mockResolvedValue({ text: "Pulsa el botón verde." });

    await expect(translateWithGemini("Press the green button.", "es")).resolves.toBe(
      "Pulsa el botón verde.",
    );
    expect(googleMocks.generateText).toHaveBeenCalledWith(expect.objectContaining({
      system: expect.stringMatching(/translate/i),
      prompt: expect.stringContaining("Target language: Spanish (es)"),
    }));
  });
});
