// HTTP routing for the fake OpenAI provider.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { buildCompletion, nextId } from "./completion.ts";
import { sendConfiguredError, sendError } from "./errors.ts";
import { parseModel, type ModelOptions } from "./model-options.ts";
import { baseUrl } from "./url.ts";
import { writeStream } from "./stream.ts";
import { countPromptTokens } from "./usage.ts";
import { wait } from "./wait.ts";

const MAX_BODY_BYTES = 1_000_000;

export type FakeProvider = { url: string; close(): Promise<void> };
export type FakeProviderOptions = { port?: number; host?: string };

class BodyError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new BodyError(413, "Request body is too large.");
    chunks.push(chunk as Buffer);
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (typeof body === "object" && body !== null && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // falls through to the 400 below
  }
  throw new BodyError(400, "Request body must be a JSON object.");
}

function wantsUsage(body: Record<string, unknown>): boolean {
  const streamOptions = body["stream_options"];
  if (typeof streamOptions !== "object" || streamOptions === null) return false;
  return (streamOptions as { include_usage?: unknown }).include_usage === true;
}

async function chatCompletions(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const body = await readJson(req);
  const parsed = parseModel(body["model"]);
  if (!parsed.ok) return sendError(res, 400, parsed.error);
  if (!Array.isArray(body["messages"])) return sendError(res, 400, '"messages" must be an array.');

  const options: ModelOptions = parsed.options;
  const model = body["model"] as string;
  if (!(await wait(options.delay, res))) return;
  if (options.status !== null) return sendConfiguredError(res, options.status);

  const promptTokens = countPromptTokens(body["messages"]);
  if (body["stream"] === true) {
    const includeUsage = wantsUsage(body);
    return writeStream(res, { id: nextId(), model, options, promptTokens, includeUsage });
  }
  // A disconnect option on a non-streaming call drops the connection with no response.
  if (options.disconnect !== null) return void res.destroy();

  const completion = buildCompletion(nextId(), model, promptTokens, options.tokens);
  const json = JSON.stringify(completion);
  res.writeHead(200, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(json),
  });
  res.end(json);
}

function listModels(req: IncomingMessage, res: ServerResponse): void {
  const auth = req.headers.authorization ?? "";
  const key = /^Bearer\s+(\S+)/i.exec(auth)?.[1];
  if (key === undefined) return sendError(res, 401, "Missing Authorization: Bearer <key> header.");
  if (key.includes("invalid")) return sendError(res, 401, "Incorrect API key provided.");
  const data = ["fake"].map((id) => ({
    id,
    object: "model",
    created: 0,
    owned_by: "fake-provider",
  }));
  const json = JSON.stringify({ object: "list", data });
  res.writeHead(200, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(json),
  });
  res.end(json);
}

const ROUTES: Record<
  string,
  { method: string; handle: (req: IncomingMessage, res: ServerResponse) => unknown }
> = {
  "/v1/chat/completions": { method: "POST", handle: chatCompletions },
  "/v1/models": { method: "GET", handle: listModels },
};

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const path = (req.url ?? "").split("?")[0] ?? "";
  const route = Object.hasOwn(ROUTES, path) ? ROUTES[path] : undefined;
  if (route === undefined) return sendError(res, 404, `Unknown route ${path}.`);
  if (req.method !== route.method) {
    return sendError(res, 405, `Use ${route.method} for ${path}.`, { allow: route.method });
  }
  try {
    await route.handle(req, res);
  } catch (error) {
    if (res.headersSent) return void res.destroy();
    if (error instanceof BodyError)
      // The unread body leaves the connection unusable, so close it.
      return sendError(res, error.status, error.message, { connection: "close" });
    sendError(res, 500, "Fake provider failed.");
  }
}

export async function startFakeProvider(options: FakeProviderOptions = {}): Promise<FakeProvider> {
  const { port = 0, host = "127.0.0.1" } = options;
  const server = createServer((req, res) => void handle(req, res));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
  // Later runtime errors: one line, no request data.
  server.on("error", (error) => console.error(`fake-provider server error: ${error.message}`));
  const address = server.address() as AddressInfo;
  let closing: Promise<void> | undefined;
  return {
    url: baseUrl(host, address.port),
    // Idempotent: later calls return the first call's promise.
    close: () =>
      (closing ??= new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections(); // open streams would keep close() waiting
      })),
  };
}
