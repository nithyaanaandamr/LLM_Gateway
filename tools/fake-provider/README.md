# @gw/fake-provider

- **Layer:** Tool (fake LLM API for tests)
- **May import:** Node built-ins only
- **Does not:** import any `@gw/*` package

A fake LLM provider for local dev and tests. Tests never spend real money. It is a real HTTP server that speaks the OpenAI wire format and knows nothing about our code, so the same server can test a future Go gateway.

## Start it

```
pnpm --filter @gw/fake-provider build   # once, and after changes
pnpm --filter @gw/fake-provider start   # http://127.0.0.1:4010
```

`FAKE_PROVIDER_PORT` changes the port (digits only, 1 to 65535; anything else prints one error line and exits 1). It logs one startup line and never logs request bodies.

## Wire format

| Route | Behaviour |
|---|---|
| `POST /v1/chat/completions` | Chat completion JSON with `usage`. With `"stream": true`: Server-Sent Events (`data: {chat.completion.chunk}`), a final chunk with `finish_reason: "stop"`, a usage chunk if `stream_options.include_usage` is true, then `data: [DONE]`. |
| `GET /v1/models` | Lists one model, `fake` (the only name chat completions accepts, besides `fake?...`). `401` without `Authorization: Bearer <key>`, and `401` if the key contains `invalid` (to test a rejected key). Other keys are ignored. |

Errors use OpenAI's shape `{"error": {"message", "type", "param", "code"}}`: invalid JSON or bad options `400`, a body over 1 MB (1,000,000 bytes) `413`, unknown route `404`, wrong method `405`. `code` is `invalid_api_key` for 401 and `rate_limit_exceeded` for 429; other statuses have `code: null`.

Request rules: the body must be a JSON object; `messages` must be an array (an empty array is allowed and gives 0 prompt tokens). The request `content-type` is not checked. `/v1/chat/completions` does not check the key. `stream_options.include_usage` adds the usage chunk only when it is exactly `true`.

## Per-request behaviour: the `model` string

Behaviour is set in `model`: `fake` or `fake?key=value&key=value`. A gateway forwards the body unchanged but may drop unknown headers, so the body is the reliable place. The full string is echoed back in `model`. Unknown keys, repeated keys, bad or too-large numbers and any other model name give `400`.

| Option | Meaning | Example |
|---|---|---|
| `delay` | ms before the first byte (0 to 10000) | `fake?delay=500` |
| `status` | answer with this HTTP error (400 to 599) and an OpenAI error body; `429` adds `retry-after: 1` | `fake?status=429` |
| `tokens` | completion token count; a stream sends that many content chunks (0 to 10000, default 20) | `fake?tokens=5` |
| `chunk_delay` | ms between stream chunks, for a slow stream (0 to 10000) | `fake?chunk_delay=200` |
| `disconnect` | destroy the socket after N content chunks, no `[DONE]` (if N is at least `tokens`, the stream drops after the last content chunk and before the finish chunk); on a non-streaming call, drop the connection with no response | `fake?tokens=10&disconnect=3` |

`fake?` and `fake?&` mean plain `fake`. Values are URL-decoded.

Combine them: `fake?tokens=5&chunk_delay=100&disconnect=2`.

## Usage counting

Exact numbers, so cost tests can assert them.

- `prompt_tokens` = number of words across all `messages[].content`. A word is a piece left after trimming the text and splitting on JavaScript `\s` (runs of whitespace); empty text is 0. When content is a list, a text part is any item with a string `text` field; other items count 0.
- `completion_tokens` = `tokens` (default 20). The reply is the words `w1 w2 w3 ...`.
- `total_tokens` = their sum.

## Use in a test

```ts
import { startFakeProvider } from "@gw/fake-provider";

const provider = await startFakeProvider({ port: 0 }); // 0 = random free port
// options: { port?, host? }; host defaults to 127.0.0.1; provider.url brackets IPv6 hosts
// point the code under test at provider.url, send model "fake?tokens=5"
await provider.close(); // also destroys open connections; safe to call twice
```

Other packages need `"@gw/fake-provider": "workspace:*"` as a dev dependency and a `references` entry in their `tsconfig.build.json`. Like the packages, it compiles to `dist/` (`exports` points there); see [ADR 0012](../../docs/decisions/0012-packages-compile-to-dist.md).

In gateway tests: the OpenAI SDK retries 429 and 5xx twice by default, honouring `retry-after`. Set `maxRetries: 0`, or the fake sees three calls.
