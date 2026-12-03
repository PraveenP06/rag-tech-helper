import { describe, expect, it, vi } from "vitest";

import type { UsageLogInput, UsageLogger } from "../../../lib/admin/usage-logger";
import { GeminiBusyError } from "../../../lib/rag/gemini-generator";
import { createPostHandler } from "./route";

const requestFor = (body: unknown): Request =>
  new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

describe("POST /api/chat", () => {
  it("rejects invalid questions", async () => {
    const handler = createPostHandler({
      retrieve: vi.fn(),
      generate: vi.fn(),
      minScore: 0.5,
    });

    const response = await handler(requestFor({ question: "" }));

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Invalid question." });
  });

  it("returns a generic failure response when a dependency fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const handler = createPostHandler({
      retrieve: vi.fn(async () => {
        throw new Error("Pinecone failed");
      }),
      generate: vi.fn(),
      minScore: 0.5,
    });

    const response = await handler(requestFor({ question: "How do I call?" }));

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "Unable to answer your question right now.",
    });
    expect(errorSpy).toHaveBeenCalledOnce();
    errorSpy.mockRestore();
  });

  it("asks the user to try again shortly when the AI model is busy", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const handler = createPostHandler({
      retrieve: vi.fn(async () => [
        {
          id: "doc-1#0",
          score: 0.9,
          text: "Open the Clock app.",
          documentId: "doc-1",
          title: "Set an alarm",
          sourceUrl: "https://example.com/alarm",
        },
      ]),
      generate: vi.fn(async () => {
        throw new GeminiBusyError();
      }),
      minScore: 0.5,
    });

    const response = await handler(requestFor({ question: "How do I set an alarm?" }));

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: "I’m getting a lot of questions right now. Please wait a minute and try again.",
    });
    errorSpy.mockRestore();
  });

  it("passes the optional conversation dependency through to answering", async () => {
    const converse = vi.fn(async (): Promise<string | undefined> => "You’re welcome!");
    const handler = createPostHandler({
      retrieve: vi.fn(async () => []),
      generate: vi.fn(),
      converse,
      minScore: 0.5,
    });

    const response = await handler(requestFor({ question: "thanks!" }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ answer: "You’re welcome!" });
    expect(converse).toHaveBeenCalledWith("thanks!");
  });

  it("translates a non-English response while preserving the original answer", async () => {
    const translate = vi.fn(async () => "Pulsa el botón verde.");
    const handler = createPostHandler({
      retrieve: vi.fn(async () => [{
        id: "doc-1#0",
        score: 0.9,
        text: "Press the green button.",
        documentId: "doc-1",
        title: "Calling guide",
        sourceUrl: "/documents/doc-1",
      }]),
      generate: vi.fn(async () => "Press the green button."),
      translate,
      minScore: 0.5,
    });

    const response = await handler(requestFor({ question: "How do I answer?", language: "es" }));

    await expect(response.json()).resolves.toMatchObject({
      answer: "Press the green button.",
      translation: { language: "es", text: "Pulsa el botón verde." },
    });
    expect(translate).toHaveBeenCalledWith("Press the green button.", "es");
  });

  it("rejects an unsupported language", async () => {
    const handler = createPostHandler({ retrieve: vi.fn(), generate: vi.fn(), minScore: 0.5 });

    const response = await handler(requestFor({ question: "How do I call?", language: " Klingon " }));

    expect(response.status).toBe(400);
  });
});

describe("POST /api/chat usage logging", () => {
  const chunk = {
    id: "doc-1#0",
    score: 0.9,
    text: "Press the green button to answer a call.",
    documentId: "doc-1",
    title: "Calling guide",
    sourceUrl: "https://example.com/calling",
  };

  it("logs successful requests with latency and grounded status", async () => {
    let loggedEntry: UsageLogInput | undefined;
    const logUsage = vi.fn<UsageLogger>(async (entry) => {
      loggedEntry = entry;
    });
    const handler = createPostHandler({
      retrieve: vi.fn(async () => [chunk]),
      generate: vi.fn(async () => "Press the green button."),
      minScore: 0.5,
      logUsage,
    });

    const response = await handler(requestFor({ question: "How do I answer a call?" }));

    expect(response.status).toBe(200);
    expect(logUsage).toHaveBeenCalledOnce();
    expect(loggedEntry).toMatchObject({ status: "ok", grounded: true });
    expect(loggedEntry?.latencyMs ?? -1).toBeGreaterThanOrEqual(0);
  });

  it("logs failed requests as errors", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let loggedEntry: UsageLogInput | undefined;
    const logUsage = vi.fn<UsageLogger>(async (entry) => {
      loggedEntry = entry;
    });
    const handler = createPostHandler({
      retrieve: vi.fn(async () => {
        throw new Error("Pinecone failed");
      }),
      generate: vi.fn(),
      minScore: 0.5,
      logUsage,
    });

    const response = await handler(requestFor({ question: "How do I call?" }));

    expect(response.status).toBe(500);
    expect(logUsage).toHaveBeenCalledOnce();
    expect(loggedEntry).toMatchObject({ status: "error", grounded: null });
    errorSpy.mockRestore();
  });

  it("still answers when the logger throws", async () => {
    const logUsage = vi.fn<UsageLogger>(async () => {
      throw new Error("Supabase down");
    });
    const handler = createPostHandler({
      retrieve: vi.fn(async () => [chunk]),
      generate: vi.fn(async () => "Press the green button."),
      minScore: 0.5,
      logUsage,
    });

    const response = await handler(requestFor({ question: "How do I answer a call?" }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ grounded: true });
  });
});

describe("POST /api/chat intent", () => {
  it("passes the classifier through and returns the intent on grounded answers", async () => {
    const classifyIntent = vi.fn(async () => "factual" as const);
    const handler = createPostHandler({
      retrieve: vi.fn(async () => [
        {
          id: "doc-1#0",
          score: 0.9,
          text: "Press the green button to answer a call.",
          documentId: "doc-1",
          title: "Calling guide",
          sourceUrl: "https://example.com/calling",
        },
      ]),
      generate: vi.fn(async () => "Press the green button."),
      classifyIntent,
      minScore: 0.5,
    });

    const response = await handler(requestFor({ question: "What is the answer button?" }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ grounded: true, intent: "factual" });
    expect(classifyIntent).toHaveBeenCalledWith("What is the answer button?");
  });
});
