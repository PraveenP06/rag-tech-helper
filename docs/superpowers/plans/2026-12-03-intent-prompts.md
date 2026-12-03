# Intent-Based Prompt Selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chat picks its system prompt from the kind of question asked (how-to, factual, explanation, creative), classified by rules first with an LLM fallback.

**Architecture:** A pure rule classifier scores weighted cues per intent. When its result is not confident, a hybrid `classifyIntent` asks an injected LLM classifier and falls back to `howto` on any failure. A prompt registry maps each intent to a grounded system prompt. `answerQuestion` classifies only after retrieval keeps a chunk, then passes the matching prompt to `generate`.

**Tech Stack:** Next.js 16 route handlers, TypeScript, Vitest, Vercel AI SDK (`ai`, `@ai-sdk/google`).

**Spec:** `docs/superpowers/specs/2026-12-03-intent-prompts-design.md`

## Global Constraints

- Intents are exactly `howto`, `factual`, `explanation`, `creative`. `howto` is the default fallback.
- Every prompt stays grounded: it contains "Answer only from the provided context" and "say you are not sure". `creative` is a looser style, never ungrounded.
- The `howto` prompt equals today's `systemPrompt` in `src/lib/rag/answer.ts` word for word.
- Rules are confident only when the top intent scores >= 2 and leads the runner-up by >= 1. Zero matches or a tie is not confident.
- An LLM classifier error, empty result or unknown label yields `howto`. Classification never fails a chat request.
- Classification runs after retrieval keeps at least one chunk, never on greeting, emergency, medical, converse or "not sure" paths.
- The chat response gains an additive `intent` field on grounded answers only. The usage log schema is untouched.
- Commit messages are plain: no `Co-Authored-By` trailer and no "Generated with Claude Code" line (project rule).
- Tests inject dependencies and never touch the network. Follow the existing Vitest style.

## Review Focus

Each line has a test in the task named in brackets.

1. Empty, whitespace-only or very long question: classifier returns `howto` without throwing. [Task 1]
2. Mixed case and punctuation ("HOW DO I TURN ON WI-FI?!") classifies the same as plain text. [Task 1]
3. Cues from two intents tie (a "why" plus a "how to"): not confident, so the LLM decides. [Task 1, Task 2]
4. LLM replies with junk ("I think it's factual, maybe") or a label with punctuation or case ("Explanation."): junk becomes undefined, a clean label is accepted. [Task 4]
5. The injected classifier throws inside `answerQuestion`: the answer is still generated with the `howto` prompt. [Task 5]

## File Structure

- `src/lib/rag/intent.ts` (new): `Intent` type, `isIntent`, `classifyByRules`, hybrid `classifyIntent`.
- `src/lib/rag/intent.test.ts` (new)
- `src/lib/rag/prompts.ts` (new): the prompt registry. The one file a developer edits to change per-intent behavior.
- `src/lib/rag/prompts.test.ts` (new)
- `src/lib/rag/gemini-generator.ts` (modify): add `classifyWithGemini`.
- `src/lib/rag/answer.ts` (modify): use the registry and classifier, return `intent`.
- `src/app/api/chat/route.ts` (modify): pass the classifier through and wire the real one.

---

### Task 1: Intent type and rule classifier

**Files:**
- Create: `src/lib/rag/intent.ts`
- Test: `src/lib/rag/intent.test.ts`

**Interfaces:**
- Produces:
  - `export const INTENTS: readonly ["howto", "factual", "explanation", "creative"]`
  - `export type Intent = (typeof INTENTS)[number]`
  - `export const DEFAULT_INTENT: Intent` (`"howto"`)
  - `export const isIntent: (value: unknown) => value is Intent`
  - `export type RuleClassification = { readonly intent: Intent; readonly confident: boolean }`
  - `export const classifyByRules: (question: string) => RuleClassification`

- [ ] **Step 0: Create the branch.** Run `git checkout -b feature/intent-based-prompts` from `main`.

- [ ] **Step 1: Write the failing tests** in `intent.test.ts`, as `it.each` tables asserting `classifyByRules(question)` equals `{ intent, confident: true }`:
  - `"How do I make the text bigger on my phone?"` -> `howto`
  - `"Show me how to turn on Wi-Fi"` -> `howto`
  - `"HOW DO I TURN ON WI-FI?!"` -> `howto` (Review Focus 2)
  - `"How many contacts can I store on my phone?"` -> `factual`
  - `"Which version of iOS do I have?"` -> `factual`
  - `"Can you explain why my screen goes dark?"` -> `explanation`
  - `"What is the difference between Wi-Fi and mobile data?"` -> `explanation`
  - `"Explain Wi-Fi like I'm five using an analogy"` -> `creative` (creative outscores the explanation cue)
  - Not confident (assert `confident: false`): `"wifi"`, `"Tell me about my tablet"`, `"Why do I need to know how to update?"` (a "why" cue and a "how to" cue tie; Review Focus 3).
  - Review Focus 1: `""`, `"   "` and a 5,000-character string of `"a "` return `{ intent: "howto", confident: false }` and do not throw.
  - `isIntent("howto")` is true; `isIntent("Howto")`, `isIntent("")` and `isIntent(undefined)` are false.

- [ ] **Step 2: Run** `npx vitest run src/lib/rag/intent.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `intent.ts`.** `classifyByRules` lowercases the question and sums weighted regex cues per intent. Strong cues weigh 2 and weak cues weigh 1. Cue ideas: how-to ("how do/can/should I", "how to", "steps", "show me how", plus weak action verbs), factual ("how many", "how much", "which", "what version"), explanation ("why", "explain", "difference between", "how does ... work", "what does ... mean"), creative ("analogy", "like I'm five", "metaphor", "story", "imagine", "in a fun way"). Pick the highest score, `confident` per the Global Constraints rule, and return `{ intent: DEFAULT_INTENT, confident: false }` when nothing matches. Tune the cue lists until every case above passes.

- [ ] **Step 4: Run the same command.** Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/rag/intent.ts src/lib/rag/intent.test.ts
git commit -m "feat(chat): classify question intent with weighted rules"
```

### Task 2: Hybrid classifier with LLM fallback

**Files:**
- Modify: `src/lib/rag/intent.ts`
- Test: `src/lib/rag/intent.test.ts`

**Interfaces:**
- Consumes: `classifyByRules`, `isIntent`, `DEFAULT_INTENT` (Task 1).
- Produces:
  - `export type ClassifyIntentDependencies = { readonly llmClassify?: (question: string) => Promise<Intent | undefined> }`
  - `export const classifyIntent: (question: string, deps?: ClassifyIntentDependencies) => Promise<Intent>`

- [ ] **Step 1: Write the failing tests** (`classifyIntent`, `llmClassify` is a `vi.fn`):
  - confident rules (`"How do I make the text bigger?"`): returns `howto` and `llmClassify` is not called.
  - not confident (`"Tell me about my tablet"`) with `llmClassify` resolving `"explanation"`: returns `explanation`, called once with the question.
  - not confident with `llmClassify` resolving `undefined`: returns `howto`.
  - not confident with `llmClassify` rejecting: returns `howto`, does not throw.
  - not confident with `llmClassify` resolving `"nonsense" as never`: returns `howto`.
  - not confident with no `llmClassify` supplied: returns `howto`.

- [ ] **Step 2: Run** `npx vitest run src/lib/rag/intent.test.ts`. Expected: FAIL, `classifyIntent` is not a function.

- [ ] **Step 3: Implement `classifyIntent`** in `intent.ts`: return the rule intent when confident, otherwise await `llmClassify` inside try/catch and accept the result only if `isIntent` is true, else `DEFAULT_INTENT`.

- [ ] **Step 4: Run the same command.** Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/rag/intent.ts src/lib/rag/intent.test.ts
git commit -m "feat(chat): fall back to an LLM classifier when rules are unsure"
```

### Task 3: Prompt registry

**Files:**
- Create: `src/lib/rag/prompts.ts`
- Test: `src/lib/rag/prompts.test.ts`

**Interfaces:**
- Consumes: `Intent`, `INTENTS` (Task 1).
- Produces: `export const PROMPTS: Readonly<Record<Intent, string>>`

- [ ] **Step 1: Write the failing tests**:
  - `PROMPTS.howto` equals exactly: `"Answer only from the provided context. Use simple plain language for older adults. Give short numbered steps. If the context does not answer the question, say you are not sure."`
  - for every intent in `INTENTS`: the prompt contains `"Answer only from the provided context"` and `"say you are not sure"`.
  - the four prompts are all different strings.
  - `PROMPTS.creative` mentions a warm tone or an analogy and does not tell the model to give numbered steps.

- [ ] **Step 2: Run** `npx vitest run src/lib/rag/prompts.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `prompts.ts`.** Shared constants for the grounding opening and the "not sure" closing, plus one style sentence per intent: `howto` numbered steps, `factual` a short direct answer first, `explanation` a short plain explanation with no steps, `creative` a warm friendly tone with a simple analogy built only from the context. Compose each prompt as opening + style + closing.

- [ ] **Step 4: Run the same command.** Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/rag/prompts.ts src/lib/rag/prompts.test.ts
git commit -m "feat(chat): add per-intent prompt registry"
```

### Task 4: Gemini LLM classifier

**Files:**
- Modify: `src/lib/rag/gemini-generator.ts`
- Test: `src/lib/rag/gemini-generator.test.ts`

**Interfaces:**
- Consumes: `Intent`, `isIntent` (Task 1); the existing private `generateTextWithGemini`.
- Produces: `export const classifyWithGemini: (question: string) => Promise<Intent | undefined>`

- [ ] **Step 1: Write the failing tests** in the existing file, reusing its `googleMocks` setup:
  - with `generateText` resolving `{ text: "explanation" }`: returns `"explanation"`, and the system prompt passed to `generateText` names all four labels.
  - `"Explanation."` and `" FACTUAL \n"` return `"explanation"` and `"factual"` (Review Focus 4).
  - `"I think it's factual, maybe"` and `""` return `undefined` (Review Focus 4).
  - a non-transient error from `generateText` propagates (the caller, `classifyIntent`, handles it).

- [ ] **Step 2: Run** `npx vitest run src/lib/rag/gemini-generator.test.ts`. Expected: FAIL, `classifyWithGemini` is not a function.

- [ ] **Step 3: Implement `classifyWithGemini`.** Call `generateTextWithGemini` with a short system prompt that lists the four labels and says to reply with exactly one label. Lowercase the reply and strip non-letters, then return it only if `isIntent` is true, otherwise `undefined`.

- [ ] **Step 4: Run the same command.** Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/rag/gemini-generator.ts src/lib/rag/gemini-generator.test.ts
git commit -m "feat(chat): add Gemini intent classifier"
```

### Task 5: Use intent in answerQuestion

**Files:**
- Modify: `src/lib/rag/answer.ts` (replace the `systemPrompt` const and the `generate` call)
- Test: `src/lib/rag/answer.test.ts`

**Interfaces:**
- Consumes: `Intent`, `DEFAULT_INTENT` (Task 1); `PROMPTS` (Task 3).
- Produces:
  - `AnswerQuestionDependencies` gains `readonly classifyIntent?: (question: string) => Promise<Intent>`
  - `AnswerQuestionResult` gains `readonly intent?: Intent`

- [ ] **Step 1: Write the failing tests** and update the existing exact-match test:
  - Update the existing "answers from retrieved guides" `toEqual` to expect `intent: "howto"` (no classifier supplied means the default).
  - with `classifyIntent` resolving `"creative"`: `generate` receives `system === PROMPTS.creative` and the result has `intent: "creative"`.
  - `classifyIntent` is called with the question and only once.
  - `classifyIntent` is not called for a greeting, an emergency question, a medical question, and a question where retrieval keeps no chunk (assert `not.toHaveBeenCalled()` for each). Results for those paths carry no `intent`.
  - an insulin question phrased with intent cues ("Explain why my insulin dose changes") still returns `MEDICAL_REFUSAL_MESSAGE` and never classifies.
  - `classifyIntent` rejecting: the answer is still generated with `PROMPTS.howto` and the result has `intent: "howto"` (Review Focus 5).

- [ ] **Step 2: Run** `npx vitest run src/lib/rag/answer.test.ts`. Expected: FAIL (the new assertions, plus the updated `toEqual`).

- [ ] **Step 3: Implement in `answer.ts`.** Remove `systemPrompt`. After `relevantChunks` is computed, resolve the intent with `classifyIntent?.(question)` inside try/catch, defaulting to `DEFAULT_INTENT`. Pass `system: PROMPTS[intent]` to `generate` and add `intent` to the grounded result.

- [ ] **Step 4: Run** `npx vitest run src/lib/rag`. Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/rag/answer.ts src/lib/rag/answer.test.ts
git commit -m "feat(chat): select the system prompt by question intent"
```

### Task 6: Wire into the chat route

**Files:**
- Modify: `src/app/api/chat/route.ts`
- Test: `src/app/api/chat/route.test.ts`

**Interfaces:**
- Consumes: `classifyIntent` (Task 2), `classifyWithGemini` (Task 4), and the `answerQuestion` dependency (Task 5).
- Produces: `ChatRouteDependencies` gains `readonly classifyIntent?: (question: string) => Promise<Intent>`

- [ ] **Step 1: Write the failing tests** in the existing file: a handler built with a `classifyIntent` mock resolving `"factual"` and one retrieved chunk returns a 200 body containing `intent: "factual"`, and the mock received the question.

- [ ] **Step 2: Run** `npx vitest run src/app/api/chat/route.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.** Add the dependency, pass it to `answerQuestion`, and in the exported `POST` wire `classifyIntent: (question) => classifyIntent(question, { llmClassify: classifyWithGemini })`.

- [ ] **Step 4: Run the same command.** Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/chat/route.ts src/app/api/chat/route.test.ts
git commit -m "feat(chat): wire intent classification into the chat route"
```

### Task 7: Verify, document and push

**Files:**
- Modify: `README.md` (a short "Intent-based prompts" note: where `PROMPTS` lives and how the rules and the LLM fallback decide)

- [ ] **Step 1: Run the full checks.** `npm test`, `npm run lint` and `npx tsc --noEmit`. Expected: all pass with no errors. Fix anything that fails before continuing.

- [ ] **Step 2: Manual check.** With the dev server running, `POST /api/chat` three questions (a how-to, a "why", and "explain Wi-Fi like I'm five") against the real knowledge base and confirm the returned `intent` values and that each answer stays grounded.

- [ ] **Step 3: Commit the docs.** `git add README.md docs/superpowers/specs/2026-12-03-intent-prompts-design.md docs/superpowers/plans/2026-12-03-intent-prompts.md`, then `git commit -m "docs: document intent-based prompts"`.

- [ ] **Step 4: Push.** `git push -u origin feature/intent-based-prompts`.
