export const INTENTS = ["howto", "factual", "explanation", "creative"] as const;

export type Intent = (typeof INTENTS)[number];

export const DEFAULT_INTENT: Intent = "howto";

export const isIntent = (value: unknown): value is Intent =>
  typeof value === "string" && (INTENTS as readonly string[]).includes(value);

export type RuleClassification = {
  readonly intent: Intent;
  readonly confident: boolean;
};

type Cue = readonly [pattern: RegExp, weight: number];

const STRONG = 2;
const WEAK = 1;

const CUES: Record<Intent, readonly Cue[]> = {
  howto: [
    [/\bhow (?:do|can|should|would) (?:i|we|you)\b/, STRONG],
    [/\bhow to\b/, STRONG],
    [/\bshow me how\b/, STRONG],
    [/\bsteps?\b/, STRONG],
    // Weight 1 can never be confident on its own (needs a score >= 2).
    [/\b(?:turn on|turn off|set up|make|change|enable|disable|connect|install|open|find)\b/, WEAK],
  ],
  factual: [
    [/\bhow (?:many|much)\b/, STRONG],
    [/\bwhat version\b/, STRONG],
    [/\bwhich version\b/, STRONG],
    [/\bwhich\b/, WEAK],
  ],
  explanation: [
    [/\bwhy\b/, STRONG],
    [/\bexplain\b/, STRONG],
    [/\bdifference between\b/, STRONG],
    [/\bhow does\b.*\bwork\b/, STRONG],
    [/\bwhat does\b.*\bmean\b/, STRONG],
  ],
  creative: [
    [/\banalogy\b/, STRONG],
    [/\blike i(?:'|’)?m (?:five|5)\b/, STRONG],
    [/\bmetaphor\b/, STRONG],
    [/\bstory\b/, STRONG],
    [/\bimagine\b/, STRONG],
    [/\bin a fun way\b/, STRONG],
  ],
};

const scoreIntent = (text: string, cues: readonly Cue[]): number =>
  cues.reduce((sum, [pattern, weight]) => sum + (pattern.test(text) ? weight : 0), 0);

export const classifyByRules = (question: string): RuleClassification => {
  const text = question.toLowerCase();
  const ranked = INTENTS.map((intent, order) => ({
    intent,
    order,
    score: scoreIntent(text, CUES[intent]),
  })).sort((a, b) => b.score - a.score || a.order - b.order);

  const [top, runnerUp] = ranked;
  if (top.score === 0) {
    return { intent: DEFAULT_INTENT, confident: false };
  }
  return {
    intent: top.intent,
    confident: top.score >= 2 && top.score - runnerUp.score >= 1,
  };
};

export const LLM_CLASSIFY_TIMEOUT_MS = 3000;

export type ClassifyIntentDependencies = {
  readonly llmClassify?: (question: string) => Promise<Intent | undefined>;
};

export const classifyIntent = async (
  question: string,
  deps: ClassifyIntentDependencies = {},
): Promise<Intent> => {
  const byRules = classifyByRules(question);
  if (byRules.confident) {
    return byRules.intent;
  }
  if (!deps.llmClassify) {
    return DEFAULT_INTENT;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const llmPromise = deps.llmClassify(question);
    // A rejection after the timeout wins the race must not surface as unhandled.
    llmPromise.catch(() => {});
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error("Intent classifier timed out.")),
        LLM_CLASSIFY_TIMEOUT_MS,
      );
    });
    const label = await Promise.race([llmPromise, timeout]);
    return isIntent(label) ? label : DEFAULT_INTENT;
  } catch {
    console.warn("Intent classifier failed; falling back to howto.");
    return DEFAULT_INTENT;
  } finally {
    clearTimeout(timer);
  }
};
