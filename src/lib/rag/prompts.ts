import type { Intent } from "./intent";

const OPENING =
  "Answer only from the provided context. Use simple plain language for older adults.";

const CLOSING =
  "If the context does not answer the question, say you are not sure.";

const STYLES: Record<Intent, string> = {
  howto: "Give short numbered steps, with each step on its own line.",
  factual: "Start with a short, direct answer, then add only the detail that helps.",
  explanation: "Give a short plain explanation in a few sentences, with no steps.",
  creative:
    "Use a warm, friendly tone and a simple analogy built only from the context.",
};

const compose = (style: string): string => `${OPENING} ${style} ${CLOSING}`;

export const PROMPTS: Readonly<Record<Intent, string>> = {
  howto: compose(STYLES.howto),
  factual: compose(STYLES.factual),
  explanation: compose(STYLES.explanation),
  creative: compose(STYLES.creative),
};
