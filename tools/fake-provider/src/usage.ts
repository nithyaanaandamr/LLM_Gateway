// Deterministic token counts so cost tests are exact.

export type Usage = { prompt_tokens: number; completion_tokens: number; total_tokens: number };

// Message content is a string or a list of parts; only text parts count.
function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part: unknown) => {
      if (typeof part !== "object" || part === null) return "";
      const { text } = part as { text?: unknown };
      return typeof text === "string" ? text : "";
    })
    .join(" ");
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

// Rule: prompt_tokens = whitespace-separated words across all message contents.
export function countPromptTokens(messages: readonly unknown[]): number {
  let total = 0;
  for (const message of messages) {
    if (typeof message !== "object" || message === null) continue;
    total += countWords(contentText((message as { content?: unknown }).content));
  }
  return total;
}

export function buildUsage(promptTokens: number, completionTokens: number): Usage {
  return {
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    total_tokens: promptTokens + completionTokens,
  };
}
