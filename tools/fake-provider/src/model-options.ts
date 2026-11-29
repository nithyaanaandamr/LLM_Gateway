// Parses the per-request behaviour carried in the `model` string:
// `fake` or `fake?key=value&key=value`. see PITFALLS.md: Fake provider behaviour rides in the model string

export type ModelOptions = {
  delay: number; // ms before the first byte
  status: number | null; // answer with this HTTP error status
  tokens: number; // completion tokens (= stream content chunks)
  chunkDelay: number; // ms between stream chunks
  disconnect: number | null; // destroy the socket after this many content chunks
};

type ParseResult = { ok: true; options: ModelOptions } | { ok: false; error: string };

const DEFAULT_TOKENS = 20;
const MAX_MS = 10_000;
const MAX_TOKENS = 10_000;

const KEYS = ["delay", "status", "tokens", "chunk_delay", "disconnect"] as const;
type Key = (typeof KEYS)[number];

function isKey(name: string): name is Key {
  return (KEYS as readonly string[]).includes(name);
}

function parseInteger(key: string, raw: string, max: number, min = 0): number | string {
  if (!/^\d+$/.test(raw)) return `Option "${key}" must be a whole number, got "${raw}".`;
  const value = Number(raw); // a huge digit string becomes Infinity, which fails the max check
  if (value > max) return `Option "${key}" is above the maximum of ${max}.`;
  if (value < min) return `Option "${key}" must be between ${min} and ${max}.`;
  return value;
}

export function parseModel(model: unknown): ParseResult {
  if (typeof model !== "string") return { ok: false, error: '"model" must be a string.' };
  const [name = "", query, ...extra] = model.split("?");
  if (name !== "fake" || extra.length > 0) {
    return { ok: false, error: `Unknown model "${model}". Use "fake" or "fake?key=value&...".` };
  }

  const options: ModelOptions = {
    delay: 0,
    status: null,
    tokens: DEFAULT_TOKENS,
    chunkDelay: 0,
    disconnect: null,
  };
  if (query === undefined) return { ok: true, options };

  const seen = new Set<string>();
  for (const [key, raw] of new URLSearchParams(query)) {
    if (!isKey(key)) return { ok: false, error: `Unknown model option "${key}".` };
    if (seen.has(key)) return { ok: false, error: `Model option "${key}" is given twice.` };
    seen.add(key);
    const value = parseInteger(
      key,
      raw,
      key === "tokens" ? MAX_TOKENS : key === "status" ? 599 : MAX_MS,
      key === "status" ? 400 : 0,
    );
    if (typeof value === "string") return { ok: false, error: value };
    if (key === "delay") options.delay = value;
    else if (key === "status") options.status = value;
    else if (key === "tokens") options.tokens = value;
    else if (key === "chunk_delay") options.chunkDelay = value;
    else options.disconnect = value;
  }
  return { ok: true, options };
}
