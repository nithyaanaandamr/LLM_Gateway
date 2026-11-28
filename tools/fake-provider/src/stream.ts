// Writes a chat completion as Server-Sent Events.
import type { ServerResponse } from "node:http";
import { buildChunk, buildUsageChunk, replyWords } from "./completion.ts";
import type { ModelOptions } from "./model-options.ts";
import { wait } from "./wait.ts";
import { buildUsage } from "./usage.ts";

export type StreamJob = {
  id: string;
  model: string;
  options: ModelOptions;
  promptTokens: number;
  includeUsage: boolean;
};

// Resolves once the bytes are handed to the socket, so a later destroy() cannot drop them.
function send(res: ServerResponse, data: unknown): Promise<void> {
  const text = typeof data === "string" ? data : JSON.stringify(data);
  return new Promise((resolve) => res.write(`data: ${text}\n\n`, () => resolve()));
}

// Returns early when the client goes away or `disconnect` is reached.
export async function writeStream(res: ServerResponse, job: StreamJob): Promise<void> {
  const { id, model, options } = job;
  const created = Math.floor(Date.now() / 1000);
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  await send(res, buildChunk(id, model, { role: "assistant", content: "" }, null, created));

  const words = replyWords(options.tokens);
  for (const [i, word] of words.entries()) {
    if (options.disconnect === i) return void res.destroy();
    if (i > 0 && !(await wait(options.chunkDelay, res))) return;
    await send(res, buildChunk(id, model, { content: i === 0 ? word : ` ${word}` }, null, created));
  }
  if (options.disconnect !== null && options.disconnect >= words.length) return void res.destroy();

  await send(res, buildChunk(id, model, {}, "stop", created));
  if (job.includeUsage) {
    await send(
      res,
      buildUsageChunk(id, model, buildUsage(job.promptTokens, options.tokens), created),
    );
  }
  await send(res, "[DONE]");
  res.end();
}
