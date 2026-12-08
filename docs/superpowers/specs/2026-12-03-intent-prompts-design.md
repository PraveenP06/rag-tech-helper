# Intent-based prompt selection (user story 9)

> As a Developer, I want the system to dynamically select or construct prompts based on the type of user question, so I can control the chatbot's behavior for different intents (e.g., factual lookup vs. explanation vs. creative response).

## Intent and why

Chat uses one hardcoded system prompt (`systemPrompt` in `src/lib/rag/answer.ts`) for every grounded answer. A developer cannot change how the bot answers a "what is" question without changing how it answers a "how do I" question. The goal is one place where each kind of question gets its own prompt.

## Goals

- Classify each grounded question into one intent: `howto`, `factual`, `explanation` or `creative`.
- Map each intent to its own system prompt in a single registry a developer edits to change behavior.
- Classify with rules first. If the rules are not confident, ask an LLM classifier.
- Keep every prompt grounded: answer only from the retrieved context, plain language for older adults, say "not sure" when the context does not answer.

## Non-goals and anti-goals

- No admin UI or database storage for prompts.
- No change to the greeting, emergency and medical gates, the `converse` fallback, or retrieval.
- A classifier mistake or LLM failure must never fail a chat request or drop the grounding rule.
- "Creative" does not mean ungrounded. It is a looser style (warmer tone, an analogy) built only from the retrieved text.

## Approaches considered

1. **Rules only.** Free, instant, deterministic, easy to test. Weak on oddly phrased questions.
2. **LLM classifier only.** Handles odd phrasing, but adds a model call, latency and non-determinism to every question.
3. **Rules first, LLM fallback when rules are unsure (chosen).** Most questions are classified for free. The LLM runs only on the ambiguous ones.

Chosen by the developer in conversation: rules first, LLM fallback on low confidence, and creative stays grounded with a looser style.

## Design

- `src/lib/rag/intent.ts` (new): `Intent` type, `classifyByRules(question)` returning `{ intent, confident }`, and `classifyIntent(question, { llmClassify })`, which uses the rules result when confident and otherwise the LLM.
- `src/lib/rag/prompts.ts` (new): `PROMPTS: Record<Intent, string>`, the registry. `howto` is today's prompt, plus a line asking for each step on its own line, and is the default.
- `src/lib/rag/answer.ts`: `answerQuestion` takes an optional `classifyIntent` dependency. It runs only after retrieval keeps at least one chunk, so ungrounded paths pay no classification cost. The selected prompt replaces the hardcoded `systemPrompt`. The result gains an `intent` field.
- `src/lib/rag/gemini-generator.ts`: add `classifyWithGemini(question)`, which returns one intent label.
- `src/app/api/chat/route.ts`: wire the classifier in. The response gains the additive `intent` field. The UI ignores it.

## Calls I made (change any of these)

- **Four intents**, with `howto` as the default fallback, because most questions in this product are how-to.
- **Confidence rule:** cues are weighted, and the rules are confident only when the top intent scores at least 2 and leads the runner-up by at least 1. Weights and thresholds are constants tuned by tests. Zero matches or a tie means not confident.
- **Fail-safe:** if the LLM errors, times out or returns an unknown label, use `howto`.
- **Classify after retrieval**, not before, to avoid LLM calls on questions that end in "not sure" or small talk.
- **`intent` in the API response** for debuggability. This does not touch the usage log schema.

## Testing (TDD)

Tests first, with injected dependencies and no network:
- rule classification per intent, plus low-confidence cases (no match, tie);
- hybrid: rules confident, so the LLM is not called; rules unsure, so the LLM is called; LLM failure or bad label, so `howto`;
- `answerQuestion` passes the matching prompt to `generate`, skips classification on ungrounded paths, and returns `intent`;
- every prompt in the registry contains the grounding rule.
