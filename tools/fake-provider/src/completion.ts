// Builds chat completion bodies and stream chunks. Replies are fixed words: w1 w2 w3 ...
import { buildUsage, type Usage } from "./usage.ts";

let counter = 0;

export function nextId(): string {
  counter += 1;
  return `chatcmpl-fake-${counter}`;
}

export function replyWords(tokens: number): string[] {
  return Array.from({ length: tokens }, (_, i) => `w${i + 1}`);
}

export function buildCompletion(id: string, model: string, promptTokens: number, tokens: number) {
  return {
    id,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: replyWords(tokens).join(" "), refusal: null },
        finish_reason: "stop",
      },
    ],
    usage: buildUsage(promptTokens, tokens),
  };
}

type Delta = { role?: "assistant"; content?: string };

export function buildChunk(
  id: string,
  model: string,
  delta: Delta,
  finishReason: "stop" | null,
  created: number,
) {
  return {
    id,
    object: "chat.completion.chunk",
    created,
    model,
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  };
}

// Last chunk when stream_options.include_usage is true: no choices, only usage.
export function buildUsageChunk(id: string, model: string, usage: Usage, created: number) {
  return { id, object: "chat.completion.chunk", created, model, choices: [], usage };
}
