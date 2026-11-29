# Board

Source of truth for all work. Workflow: [README.md](README.md).

## In progress

| ID | Task | Phase | Acceptance criteria |
|---|---|---|---|

## In review

| ID | Task | Phase | Acceptance criteria |
|---|---|---|---|
| GW-048 | Plan Phase 2 tasks | 2 | Phase 2 is split into ordered board tasks with acceptance criteria and no open questions per task: key lookup, pass-through (non-streaming, then streaming), rate limits, budget enforcement, Redis failure mode, and the hand-off of log events to the queue (built in Phase 3); owner decisions are listed as Open topics; owner approves the plan |
| GW-007 | Fake provider server | 2 | Streaming + non-streaming; configurable delay, error, disconnect (OpenAI wire format; per-request options ride in the `model` string, see `tools/fake-provider/README.md`) |
| GW-046 | Test that workspace dependencies match tsconfig references | 2 | A test fails when a `package.json` workspace dependency (`@gw/*`) has no matching `references` entry in that package's `tsconfig.build.json`, or the reverse (see PITFALLS.md: Workspace dependency needs a tsconfig reference); runs in CI |

## Ready

| ID | Task | Phase | Acceptance criteria |
|---|---|---|---|
| GW-009 | Research Redis failure handling | 2 | Findings recorded in a new ADR superseding 0008 |

## Backlog

| ID | Task | Phase | Acceptance criteria |
|---|---|---|---|
| GW-027 | Readiness route `GET /ready` | 1 | 200 when a DB query succeeds, 503 in our error shape when not; `routes/health-routes.ts` comment updated (it promises this "with the first DB-backed task") |
| GW-028 | Admin API behind a proxy: trust proxy setting | 1 | `ADMIN_API_TRUST_PROXY` config; `request.ip` is the real client IP behind Cloudflare Tunnel / ALB; a test shows two clients get separate auth rate-limit buckets |
| GW-029 | Shared auth rate-limit store (Redis) | 1 | Limits hold across two admin-api instances and a restart; uses Better Auth `secondaryStorage` or `customStorage` on our Redis |
| GW-030 | Password reset and email verification | 1 | Needs an email sender (dev: log or fake inbox); reset link expires; reset revokes other sessions; tests cover token reuse and expiry |
| GW-031 | Dashboard and admin API cookie setup | 1 | Dev: Vite proxies `/api` to admin-api; browser sign-in sets the cookie and `/api/me` works; production topology documented; no CORS unless chosen in an ADR |
| GW-032 | Sign-out reports failure when the session can't be deleted | 1 | With the DB down, sign-out returns 5xx in our error shape (or retries); the response never claims success while the session row survives; a test covers it |
| GW-033 | Clear the key cache on revoke, project delete and provider key change | 2 | revoke, project delete, and provider key replace or delete remove the affected cache entries in the same request (`revokeGatewayKey` returns the key hash; project delete and provider key changes read the project's key hashes first); admin-api reads `REDIS_URL`; a test shows the gateway rejects a key right after revoke and uses the new provider key right after a replace; behaviour when Redis is down follows the ADR that supersedes 0008 (GW-009) Depends on: GW-054, GW-009. |
| GW-034 | Rate limit admin API writes per user | 1 | **Required before first deployment** (a burst of creates from one user holds pooled connections while it waits for the cap lock, see PITFALLS.md: Lock waits share the database pool). POST/PUT/PATCH/DELETE under `/api/projects` limited per user (e.g. 60/min); over the limit: 429 `RATE_LIMITED` with `Retry-After`; a test covers it |
| GW-035 | Master key rotation | 2 | Config takes a current key plus older versioned keys; a command re-encrypts every provider key to the current version; the gateway decrypts both during rotation; runbook in the README |
| GW-036 | Check the provider key with the provider on save | 2 | PUT tests the key against the provider's models endpoint (fake provider in tests); a rejected key: 400 with a clear message; a provider timeout doesn't lose the save; never logs the key |
| GW-037 | Database pool size setting and pooler plan for deployment | 1 | `DATABASE_POOL_MAX` config (default 10, validated at startup) used by `createDb`; README gives the formula (app instances × pool size + other apps ≤ Postgres `max_connections`, with headroom); pool wait timeout (`connectionTimeoutMillis`) decided; PgBouncer (transaction mode) or the cloud equivalent chosen once ADR 0009's host is picked; confirm advisory *transaction* locks work under it |
| GW-038 | Post-deploy smoke test | 6 | A script runs the Phase 1 flow against a live URL over HTTPS, taking the API URL and the trusted origin as inputs: sign in a dedicated test account (credentials from the secret store, not a new sign-up each run) → create a project → set a provider key → issue, list and revoke a gateway key → delete the project; exits non-zero and names the failed step; cleans up even when a step fails; never prints the password, session token or full keys; runs after every deploy and by hand; the provider-key step still works once GW-036 checks keys with the provider; runbook in the README |
| GW-039 | Restore a deleted project within 30 days | 4 | `DELETE /api/projects/:projectId` sets `deleted_at` instead of removing the row, and revokes all the project's gateway keys at once (clearing their cache, GW-033); a deleted project is missing from the list and its routes answer 404, like "not yours"; `POST /api/projects/:projectId/restore` by the owner within 30 days brings back the project and its settings, never its gateway keys (the owner issues new ones), and the ownership test covers this route; after 30 days restore answers 404 and a daily worker job hard-deletes the project with today's cascade; a deleted project doesn't hold its name or count toward the 100-project cap, so restore takes the cap lock (ADR 0013) and answers 409 if the name is taken or the cap is full; whether the provider key is kept for the 30 days or deleted at once is decided and written in security.md; request logs keep pointing at the same project ID; data-model decision 4 and api.md updated |
| GW-043 | Protect session tokens at rest | 1 | **Required before first deployment.** Reading the database no longer gives usable sessions: the stored session token is a hash (or Better Auth's equivalent; find how it supports this); a test shows a stored value can't be used as a cookie; what happens to existing sessions is decided; PITFALLS "Session tokens in plain text" updated |
| GW-049 | Gateway app skeleton | 2 | `apps/gateway` builds to `dist/` like admin-api (ADR 0012: `tsconfig.build.json`, `build`/`dev`/`start` scripts); `loadConfig(env)` validates `GATEWAY_PORT`, `GATEWAY_HOST`, `LOG_LEVEL` and lists every problem in one message; `GET /health` is 200; unknown routes and errors answer in the gateway error shape (D8); every response has an `x-request-id` (UUID v7); `authorization` is redacted from logs; SIGTERM closes cleanly; tests: config, error shape, 404, and a real-process test (start, health, SIGTERM, source maps) Depends on: none (D1 and D8 are decided). |
| GW-050 | Resolve a gateway key from Postgres | 2 | new entry `@gw/db/gateway` (gateway-only reads; lint bans it in admin-api, with a case in `tools/repo-checks`) exports `findGatewayKeyByHash(db, keyHash)`: key ID, project ID, revoked flag and the project's encrypted provider key (or none) in one query; gateway service `resolveGatewayKey` checks format, hashes, looks up and decrypts, returning a result union (`ok` / `invalid_key` / `no_provider_key` / `provider_key_unreadable`); unknown, revoked and malformed keys give the same `invalid_key`; `errorForLog` moves from admin-api to `@gw/db` and both apps use it; the Phase 1 E2E test switches to `findGatewayKeyByHash`; gateway config adds `DATABASE_URL`, `MASTER_KEY`; tests on real Postgres Depends on: GW-049. |
| GW-051 | Non-streaming pass-through | 2 | `POST /v1/chat/completions` with a valid gateway key forwards the JSON body to `PROVIDER_BASE_URL` with the project's provider key and returns the provider's status and body; only allow-listed headers cross in each direction (the gateway key never reaches the provider; no hop-by-hop headers); over `GATEWAY_BODY_LIMIT`: 413 `input_too_large`; `stream: true` answers 400 "streaming not supported yet" until GW-052; provider errors and timeouts map to the D8 table; tests use the OpenAI SDK (`maxRetries: 0`) against the gateway and the fake provider over real HTTP, including `fake?status` 401, 429 and 500, `delay` past the timeout and `disconnect`, and check the fake received the provider key, not the gateway key Depends on: GW-050, GW-007 merged. |
| GW-052 | Streaming pass-through | 2 | `stream: true` streams SSE from the provider to the client as chunks arrive (`stream.pipeline`, so a slow client slows the upstream read instead of filling memory); the gateway asks the provider for usage (`stream_options.include_usage: true`) and removes that extra chunk if the client did not ask for it; it records usage from the last chunk, time to first token and duration; when the client disconnects the upstream request is aborted within 1 s and output tokens are estimated (`usage_source: estimated`); a provider drop mid-stream ends the client stream so the SDK raises; tests: SDK stream equals the fake's chunks, `chunk_delay`, `disconnect=N`, client abort mid-stream Depends on: GW-051. |
| GW-053 | Redis package and gateway connection | 2 | new package `@gw/redis` (ADR 0012 layout) exports `createRedis(url)` with hot-path settings (command timeout, no offline queue, bounded retries) so a command fails within the timeout instead of hanging while Redis is down, and `@gw/redis/testing` starts one Redis container per test run; the gateway reads `REDIS_URL`, connects at startup and closes on shutdown; `code-structure.md` and lint list who may import it (tested in `tools/repo-checks`); a test stops Redis and shows a command fails within the timeout Depends on: GW-049. |
| GW-054 | Gateway key cache in Redis | 2 | `resolveGatewayKey` reads `gk:<sha256 hex>` first and falls back to Postgres on a miss, writing the entry with a TTL (`GATEWAY_KEY_CACHE_TTL_SECONDS`, default 60); the entry holds IDs, the revoked flag and the encrypted provider key only (never the gateway key or a decrypted key); unknown keys are cached as "not found" for a short TTL; a Redis read error falls back to Postgres; key names and a delete helper live in `@gw/redis` for GW-033; tests: second request does no Postgres read, expiry, Redis down falls back, a stored entry contains no plaintext Depends on: GW-050, GW-053. |
| GW-055 | Hand each request's log event to the queue | 2 | new package `@gw/queue` holds the `log.write` job name and its payload schema (Zod; the fields of `logs.request_logs` except cost, which the Phase 3 worker computes from the dated price); `OUTCOMES` and `REASONS` move to the `@gw/shared` main entry with the reasons Phase 2 adds, and a migration updates the CHECK; after every authenticated request (success, provider error, gateway error, client disconnect) the gateway enqueues one job after the response has ended, never before; an enqueue failure logs one metadata-only warning and never changes the client's response; tests read each job from Redis and check every field; no prompt or response text in any payload (tested) Depends on: GW-052, GW-053. |
| GW-056 | Rate limit per gateway key | 2 | each gateway key may make at most `GATEWAY_RATE_LIMIT_PER_MINUTE` requests (default 60) per UTC minute, counted by one Redis Lua script (INCR and expiry together, ADR 0013); over the limit: 429 `rate_limit_requests` with `retry-after` (seconds to the next window) and a blocked log job; the check runs before decrypting and forwarding; tests: N + 10 parallel requests give exactly N successes; the next window resets; Redis down answers 503 until GW-061 Depends on: GW-053, GW-055. |
| GW-057 | Model pricing table and cost function | 2 | `app.model_pricing` (provider, model, input, cached-input and output price in nano-dollars per million tokens, `valid_from`) with a migration; an idempotent CLI loads prices from a checked-in JSON file (includes the fake provider's `fake` model); `calculateCostNanos(usage, price)` in `@gw/shared` (pure, `bigint`, rounds up); `findModelPrice(db, provider, model, at)` in `@gw/db/gateway`; tests pin rounding, cached tokens and the price valid at a given time Depends on: GW-050. |
| GW-058 | Project budget setting | 2 | `app.project_budgets` (1:1 with projects, cascade): monthly cap, throttle percent (default 90) and in-flight limit (default 2) only if D4 = A; `GET/PUT/DELETE /api/projects/:projectId/budget` in the project scope with a strict body (cap as whole cents, stored as nano-dollars); no row means no cap; a change clears the project's key cache entries (GW-033 helper); `findGatewayKeyByHash` returns the budget; the ownership and route-inventory tests cover the new routes with no edits (verified: `project-ownership.test.ts` walks every `:projectId` route) Depends on: GW-033, GW-057. |
| GW-059 | Budget reservation and hard cap | 2 | before forwarding, the gateway reserves the request's maximum cost (input: UTF-8 bytes of message text plus a per-message allowance, × input price; output: `max_tokens` or `max_completion_tokens` × output price, setting `GATEWAY_DEFAULT_MAX_TOKENS` when the client sent neither) with one Lua script on the project's month-to-date counter (UTC month); spent ≥ cap: 429 `budget_cap_reached`; reservation does not fit: 429 `budget_reservation_exceeded`; both with `x-should-retry: false` and a blocked log job; at the end (success, error, disconnect) the reservation is replaced by the real cost (provider usage, or the estimate on disconnect); an unpriced model is refused (400 `model_not_priced`) when the project has a budget; tests: 20 parallel requests near the cap never take spend past it; each end path reconciles Depends on: GW-052, GW-054, GW-055, GW-057, GW-058. |
| GW-060 | Near-budget in-flight limit | 2 | Only if the in-flight tier is revived after the Phase 5 load test (owner chose no in-flight tier, 2026-11-29). at or above the project's throttle percent, each gateway key may have at most the project's in-flight limit of open requests (Redis counter with a safety expiry so a crashed gateway can't leave it stuck); over: 429 `in_flight_limit`, `retry-after: 1`, blocked log job; the slot is released on success, error and client disconnect (one test each); below the threshold nothing is counted Depends on: GW-059. |
| GW-061 | Apply the Redis failure ADR | 2 | **Stays in Backlog until GW-009 is accepted.** each Redis use (key cache, rate limit, budget, in-flight, enqueue, admin-api cache delete) behaves as the ADR superseding 0008 says, configured as it says; tests stop the Redis container mid-run in each mode and check status codes, log jobs and recovery; the testing-strategy must-test "Redis down (both modes)" passes Depends on: GW-009, GW-033, GW-054 to GW-060. |
| GW-062 | Phase 2 E2E | 2 | one test runs admin-api, gateway and the fake provider as real processes with Postgres and Redis: sign up, project, provider key, budget, gateway key; OpenAI SDK non-streaming and streaming calls succeed; the rate limit answers 429; the budget blocks; revoke, then the next call is 401; a log job exists per request; no key appears in stdout or stderr Depends on: all above. |

## Done

| ID | Task | Phase | Completed |
|---|---|---|---|
| GW-001 | Repo skeleton and docs | 0 | 2026-10-22 |
| GW-002 | Decide ADRs 0002–0009 | 0 | 2026-10-22 |
| GW-008 | Protect `main`: repo made public, branch protection applied | 0 | 2026-10-21 |
| GW-003 | Install toolchain (Node 24, pnpm 12, OrbStack) | 0 | 2026-10-22 |
| GW-004 | Root tooling: TypeScript, ESLint, Prettier, Vitest | 0 | 2026-10-22 |
| GW-005 | Local infra running | 0 | 2026-10-22 |
| GW-011 | Board sync bot and review label gate | 0 | 2026-10-22 |
| GW-006 | CI workflow | 0 | 2026-10-22 |
| GW-010 | Finalise roadmap and Phase 1 tasks | 0 | 2026-10-22 |
| GW-022 | Close Sprint 01, start Sprint 02 | 0 | 2026-10-22 |
| GW-012 | Data model spec | 1 | 2026-10-31 |
| GW-013 | DB package: Drizzle + Testcontainers | 1 | 2026-10-31 |
| GW-015 | Crypto and key helpers in `shared` | 1 | 2026-10-31 |
| GW-016 | Admin API skeleton | 1 | 2026-10-31 |
| GW-026 | Board bot rebuilds its branch instead of merging main | 0 | 2026-10-31 |
| GW-014 | App schema and migrations | 1 | 2026-11-20 |
| GW-017 | Dashboard auth (Better Auth) | 1 | 2026-11-21 |
| GW-018 | Projects API | 1 | 2026-11-21 |
| GW-020 | Gateway key API | 1 | 2026-11-21 |
| GW-019 | Provider key API | 1 | 2026-11-21 |
| GW-021 | Phase 1 E2E test | 1 | 2026-11-21 |
| GW-040 | Close Sprint 02, start Sprint 03 | 1 | 2026-11-21 |
| GW-023 | Source maps in `start` and `dev` | 1 | 2026-11-28 |
| GW-025 | Fix board-bot PITFALLS reference | 0 | 2026-11-28 |
| GW-044 | Fix the flaky long-URL error test | 1.5 | 2026-11-28 |
| GW-041 | Code structure spec | 1.5 | 2026-11-28 |
| GW-045 | Opaque database handle for apps | 1.5 | 2026-11-28 |
| GW-024 | Move error shape types to `shared` | 1 | 2026-11-28 |
| GW-042 | Enforce code boundaries in ESLint | 1.5 | 2026-11-28 |
| GW-047 | Close Sprint 03, start Sprint 04 | 1.5 | 2026-11-29 |
