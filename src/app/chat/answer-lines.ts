/**
 * Splits an assistant answer into display lines so numbered steps each get their own line,
 * even when the model runs them together ("1. Open Settings. 2. Tap Display.").
 */
export function splitAnswerLines(text: string): string[] {
  return text
    .replace(/([.!?:])[ \t]+(?=\d{1,2}[.)][ \t]+\S)/g, "$1\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}
