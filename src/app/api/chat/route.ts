import { z } from "zod";

import {
  logUsageToSupabase,
  type UsageLogInput,
  type UsageLogger,
} from "@/lib/admin/usage-logger";
import {
  answerQuestion,
  DEFAULT_MIN_SCORE,
  type GeneratedAnswer,
  type RetrievedChunk,
} from "@/lib/rag/answer";
import {
  GeminiBusyError,
  classifyWithGemini,
  converseWithGemini,
  generateWithGemini,
  translateWithGemini,
} from "@/lib/rag/gemini-generator";
import { classifyIntent as classifyQuestionIntent, type Intent } from "@/lib/rag/intent";
import { isLanguageCode, LANGUAGE_CODES, type LanguageCode } from "@/lib/rag/languages";
import { retrieveFromPinecone } from "@/lib/rag/pinecone-retriever";

const questionSchema = z.object({ question: z.string().min(1).max(500), language: z.enum(LANGUAGE_CODES).default("en") });

export type ChatRouteDependencies = {
  readonly retrieve: (question: string) => Promise<readonly RetrievedChunk[]>;
  readonly generate: (prompt: GeneratedAnswer) => Promise<string>;
  readonly converse?: (message: string) => Promise<string | undefined>;
  readonly classifyIntent?: (question: string) => Promise<Intent>;
  readonly translate?: (text: string, language: LanguageCode) => Promise<string>;
  readonly minScore: number;
  readonly logUsage?: UsageLogger;
};

export type ChatPostHandler = (request: Request) => Promise<Response>;

const invalidRequest = (): Response => Response.json({ error: "Invalid question." }, { status: 400 });

const BUSY_MESSAGE = "I’m getting a lot of questions right now. Please wait a minute and try again.";

export const createPostHandler = ({
  retrieve,
  generate,
  converse,
  classifyIntent,
  translate,
  minScore,
  logUsage,
}: ChatRouteDependencies): ChatPostHandler =>
  async (request) => {
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return invalidRequest();
    }

    const parsedBody = questionSchema.safeParse(body);
    if (!parsedBody.success) {
      return invalidRequest();
    }

    // Usage logging is observability, never part of answering: it runs on
    // both the success and failure paths, and its own failures are swallowed
    // so logging can never break a chat request.
    const recordUsage = async (entry: UsageLogInput): Promise<void> => {
      if (!logUsage) {
        return;
      }
      try {
        await logUsage(entry);
      } catch {
        // Intentionally swallowed: logging must never fail a chat request.
      }
    };

    const startedAt = Date.now();
    try {
      const result = await answerQuestion({
        question: parsedBody.data.question,
        retrieve,
        generate,
        converse,
        classifyIntent,
        minScore,
      });
      let responseResult = result;
      if (parsedBody.data.language !== "en" && translate && isLanguageCode(parsedBody.data.language)) {
        try {
          const translated = await translate(result.answer, parsedBody.data.language);
          if (!translated) throw new Error("Gemini returned an empty translation.");
          responseResult = {
            ...result,
            translation: { language: parsedBody.data.language, text: translated },
          };
        } catch {
          responseResult = { ...result, translationError: true };
        }
      }
      await recordUsage({
        latencyMs: Date.now() - startedAt,
        status: "ok",
        grounded: responseResult.grounded,
      });
      return Response.json(responseResult);
    } catch (error: unknown) {
      await recordUsage({ latencyMs: Date.now() - startedAt, status: "error", grounded: null });
      console.error("Grounded answer request failed.", error);
      if (error instanceof GeminiBusyError) {
        return Response.json({ error: BUSY_MESSAGE }, { status: 503 });
      }
      return Response.json({ error: "Unable to answer your question right now." }, { status: 500 });
    }
  };

export const POST = createPostHandler({
  retrieve: retrieveFromPinecone,
  generate: generateWithGemini,
  converse: converseWithGemini,
  classifyIntent: (question) =>
    classifyQuestionIntent(question, { llmClassify: classifyWithGemini }),
  minScore: DEFAULT_MIN_SCORE,
  translate: translateWithGemini,
  logUsage: logUsageToSupabase,
});
