import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startFakeProvider, type FakeProvider } from "./index.ts";

let provider: FakeProvider;
beforeAll(async () => {
  provider = await startFakeProvider({ port: 0 });
});
afterAll(async () => {
  await provider.close();
});

// Loose shape for assertions; fields a response lacks are simply undefined at runtime.
type Json = {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: {
    message: { role: string; content: string };
    delta: { role?: string; content?: string };
    finish_reason: string | null;
  }[];
  usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
  error: { message: string; type: string; code: string | null };
  data: { id: string }[];
};

function chat(
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): Promise<Response> {
  return fetch(`${provider.url}/v1/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const messages = [
  { role: "system", content: "be brief" }, // 2 words
  { role: "user", content: "hello   there\nfriend" }, // 3 words
  { role: "user", content: [{ type: "text", text: "one two" }, { type: "image_url" }] }, // 2 words
];

// Reads a body to its end, keeping what arrived even if the connection drops.
async function readPartial(res: Response): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  try {
    for await (const part of res.body as AsyncIterable<Uint8Array>) {
      text += decoder.decode(part, { stream: true });
    }
  } catch {
    // dropped connection
  }
  return text;
}

async function sseData(res: Response): Promise<string[]> {
  const text = await res.text();
  return text
    .split("\n\n")
    .filter((block) => block.startsWith("data: "))
    .map((block) => block.slice("data: ".length));
}

describe("non-streaming", () => {
  it("returns a chat completion with exact usage", async () => {
    const res = await chat({ model: "fake", messages });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = (await res.json()) as Json;
    expect(body).toMatchObject({ object: "chat.completion", model: "fake" });
    expect(body.id).toMatch(/^chatcmpl-/);
    expect(typeof body.created).toBe("number");
    expect(body.choices[0]!).toMatchObject({
      index: 0,
      finish_reason: "stop",
      message: { role: "assistant" },
    });
    expect(body.choices[0]!.message.content.split(" ")).toHaveLength(20);
    expect(body.usage).toEqual({ prompt_tokens: 7, completion_tokens: 20, total_tokens: 27 });
  });

  it("counts zero prompt tokens for empty content", async () => {
    const res = await chat({ model: "fake", messages: [{ role: "user", content: "  " }] });
    const body = (await res.json()) as Json;
    expect(body.usage.prompt_tokens).toBe(0);
  });

  it("is deterministic across calls", async () => {
    const a = (await (await chat({ model: "fake", messages })).json()) as Json;
    const b = (await (await chat({ model: "fake", messages })).json()) as Json;
    expect(a.choices).toEqual(b.choices);
    expect(a.usage).toEqual(b.usage);
  });
});

describe("streaming", () => {
  it("sends SSE chunks, a finish chunk and [DONE] (no usage by default)", async () => {
    const res = await chat({ model: "fake?tokens=3", messages, stream: true });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    expect(res.headers.get("cache-control")).toBe("no-cache");
    const data = await sseData(res);
    expect(data.at(-1)).toBe("[DONE]");
    const chunks = data.slice(0, -1).map((d) => JSON.parse(d) as Json);
    // role chunk + 3 content chunks + finish chunk
    expect(chunks).toHaveLength(5);
    for (const chunk of chunks) expect(chunk).toMatchObject({ object: "chat.completion.chunk" });
    expect(chunks[0]!.choices[0]!.delta.role).toBe("assistant");
    const text = chunks.map((c) => c.choices[0]!.delta.content ?? "").join("");
    expect(text).toBe("w1 w2 w3");
    expect(chunks.at(-1)!.choices[0]!.finish_reason).toBe("stop");
    expect(chunks.some((c) => "usage" in c)).toBe(false);
  });

  it("adds a usage chunk when include_usage is true", async () => {
    const res = await chat({
      model: "fake?tokens=4",
      messages,
      stream: true,
      stream_options: { include_usage: true },
    });
    const data = await sseData(res);
    expect(data.at(-1)).toBe("[DONE]");
    const last = JSON.parse(data.at(-2)!) as Json;
    expect(last.choices).toEqual([]);
    expect(last.usage).toEqual({ prompt_tokens: 7, completion_tokens: 4, total_tokens: 11 });
    const finish = JSON.parse(data.at(-3)!) as Json;
    expect(finish.choices[0]!.finish_reason).toBe("stop");
  });

  it.each([["true"], [1], ["yes"], [null]])(
    "include_usage=%j (not exactly true) adds no usage chunk",
    async (flag) => {
      const res = await chat({
        model: "fake?tokens=2",
        messages,
        stream: true,
        stream_options: { include_usage: flag },
      });
      const data = await sseData(res);
      expect(data.some((d) => d.includes('"usage"'))).toBe(false);
    },
  );

  it("sends only the role and finish chunks for tokens=0", async () => {
    const data = await sseData(await chat({ model: "fake?tokens=0", messages, stream: true }));
    expect(data).toHaveLength(3);
  });
});

describe("model options", () => {
  it("echoes the full model string", async () => {
    const res = await chat({ model: "fake?tokens=2&delay=0", messages });
    expect(((await res.json()) as Json).model).toBe("fake?tokens=2&delay=0");
  });

  it("delay waits before the first byte", async () => {
    const start = Date.now();
    const res = await chat({ model: "fake?delay=150", messages });
    expect(res.status).toBe(200);
    expect(Date.now() - start).toBeGreaterThanOrEqual(130);
  });

  it.each([400, 401, 403, 500, 503])("status=%i returns an OpenAI error body", async (status) => {
    const res = await chat({ model: `fake?status=${status}`, messages });
    expect(res.status).toBe(status);
    const body = (await res.json()) as Json;
    expect(typeof body.error.message).toBe("string");
    expect(typeof body.error.type).toBe("string");
    expect(res.headers.get("retry-after")).toBeNull();
  });

  it("status=429 adds retry-after and a rate limit error type", async () => {
    const res = await chat({ model: "fake?status=429", messages, stream: true });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("1");
    expect(((await res.json()) as Json).error.type).toBe("rate_limit_error");
  });

  it.each([
    [401, "invalid_api_key"],
    [429, "rate_limit_exceeded"],
    [500, null],
  ])("status=%i sets error code %s", async (status, code) => {
    const res = await chat({ model: `fake?status=${status}`, messages });
    expect(((await res.json()) as Json).error.code).toBe(code);
  });

  it("tokens sets the completion count", async () => {
    const res = await chat({ model: "fake?tokens=7", messages });
    const body = (await res.json()) as Json;
    expect(body.usage.completion_tokens).toBe(7);
    expect(body.usage.total_tokens).toBe(14);
    expect(body.choices[0]!.message.content.split(" ")).toHaveLength(7);
  });

  it("chunk_delay spaces out stream chunks", async () => {
    const start = Date.now();
    const res = await chat({ model: "fake?tokens=3&chunk_delay=60", messages, stream: true });
    const data = await sseData(res);
    expect(data.at(-1)).toBe("[DONE]");
    // 2 gaps between 3 content chunks
    expect(Date.now() - start).toBeGreaterThanOrEqual(100);
  });

  it("disconnect ends the stream mid-way with no [DONE]", async () => {
    const res = await chat({ model: "fake?tokens=5&disconnect=2", messages, stream: true });
    expect(res.status).toBe(200);
    const received = await readPartial(res);
    expect(received).not.toContain("[DONE]");
    expect(received).not.toContain('"finish_reason":"stop"');
  });

  it.each([5, 9])(
    "disconnect=%i (>= tokens) drops after the last chunk, before finish",
    async (n) => {
      const res = await chat({ model: `fake?tokens=5&disconnect=${n}`, messages, stream: true });
      const received = await readPartial(res);
      expect(received).toContain('"content":" w5"');
      expect(received).not.toContain('"finish_reason":"stop"');
      expect(received).not.toContain("[DONE]");
    },
  );

  it("disconnect on a non-streaming call drops the connection", async () => {
    await expect(chat({ model: "fake?disconnect=0", messages })).rejects.toThrow();
  });

  it.each([
    ["fake?bogus=1", /Unknown model option "bogus"/],
    ["fake?tokens=abc", /"tokens" must be a whole number/],
    ["fake?tokens=-1", /"tokens" must be a whole number/],
    ["fake?delay=10000000000", /"delay" is above the maximum of 10000/],
    ["fake?tokens=" + "9".repeat(400), /"tokens" is above the maximum of 10000/],
    ["fake?status=200", /"status" must be between 400 and 599/],
    ["fake?delay=1&delay=2", /given twice/],
    ["gpt-4o", /Unknown model/],
  ])("rejects model %s with 400", async (model, message) => {
    const res = await chat({ model, messages });
    expect(res.status).toBe(400);
    expect(((await res.json()) as Json).error.message).toMatch(message);
  });

  it("rejects a missing model or messages", async () => {
    expect((await chat({ messages })).status).toBe(400);
    expect((await chat({ model: "fake" })).status).toBe(400);
  });
});

describe("GET /v1/models", () => {
  const list = (headers: Record<string, string> = {}) =>
    fetch(`${provider.url}/v1/models`, { headers });

  it("lists models for any bearer key", async () => {
    const res = await list({ authorization: "Bearer sk-anything" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Json;
    expect(body.object).toBe("list");
    expect(body.data.map((m) => m.id)).toEqual(["fake"]);
  });

  it("answers 401 without an Authorization header", async () => {
    const res = await list();
    expect(res.status).toBe(401);
    expect(((await res.json()) as Json).error).toMatchObject({ type: "invalid_request_error" });
  });

  it("answers 401 for a key containing 'invalid'", async () => {
    expect((await list({ authorization: "Bearer sk-invalid-key" })).status).toBe(401);
  });
});

describe("request errors", () => {
  it("rejects invalid JSON with 400", async () => {
    const res = await fetch(`${provider.url}/v1/chat/completions`, {
      method: "POST",
      body: "{nope",
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as Json).error.message).toMatch(/JSON/);
  });

  it("rejects a body over 1 MB with 413", async () => {
    const big = JSON.stringify({ model: "fake", messages: [{ content: "x".repeat(1_100_000) }] });
    const res = await fetch(`${provider.url}/v1/chat/completions`, { method: "POST", body: big });
    expect(res.status).toBe(413);
    expect(((await res.json()) as Json).error.message).toMatch(/too large/);
  });

  it("answers 404 for unknown routes", async () => {
    const res = await fetch(`${provider.url}/v1/nothing`);
    expect(res.status).toBe(404);
    expect(((await res.json()) as Json).error).toBeDefined();
  });

  it("answers 405 for the wrong method", async () => {
    const res = await fetch(`${provider.url}/v1/chat/completions`);
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
    expect((await fetch(`${provider.url}/v1/models`, { method: "POST" })).status).toBe(405);
  });
});

describe("startFakeProvider", () => {
  it("close() returns even while a stream is open", async () => {
    const local = await startFakeProvider({ port: 0 });
    const res = await fetch(`${local.url}/v1/chat/completions`, {
      method: "POST",
      body: JSON.stringify({
        model: "fake?tokens=50&chunk_delay=1000",
        messages,
        stream: true,
      }),
    });
    expect(res.status).toBe(200);
    const start = Date.now();
    await local.close();
    expect(Date.now() - start).toBeLessThan(1000);
    await res.body?.cancel().catch(() => undefined);
  });

  it("close() can be called twice", async () => {
    const local = await startFakeProvider({ port: 0 });
    const first = local.close();
    await expect(local.close()).resolves.toBeUndefined();
    await expect(first).resolves.toBeUndefined();
  });

  it("builds a valid URL for an IPv6 host", async (ctx) => {
    let v6: FakeProvider;
    try {
      v6 = await startFakeProvider({ port: 0, host: "::1" });
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "EAFNOSUPPORT" || code === "EADDRNOTAVAIL") return ctx.skip();
      throw error;
    }
    try {
      expect(v6.url).toMatch(/^http:\/\/\[::1\]:\d+$/);
      const res = await fetch(`${v6.url}/v1/models`, { headers: { authorization: "Bearer k" } });
      expect(res.status).toBe(200);
    } finally {
      await v6.close();
    }
  });

  it("uses a random port when port is 0", async () => {
    const other = await startFakeProvider({ port: 0 });
    expect(other.url).not.toBe(provider.url);
    await other.close();
  });
});
