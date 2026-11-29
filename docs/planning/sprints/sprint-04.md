# Sprint 04

- **Dates:** 2026-11-29 to TBD
- **Goal:** Phase 2 foundation: break the gateway hot path into tasks, build the fake provider, and settle how the gateway behaves when Redis is down

## Scope

| ID | Task | Status |
|---|---|---|
| GW-047 | Close Sprint 03, start Sprint 04 | Done |
| GW-048 | Plan Phase 2 tasks | Open |
| GW-007 | Fake provider server | Open |
| GW-009 | Research Redis failure handling | Open |
| GW-046 | Test that workspace dependencies match tsconfig references | Open |

Status is `Open` or `Done`. The board bot sets `Done` after merge.

Order: GW-048 first; the gateway tasks it creates follow in a later sprint, or this one if there is room. GW-007 and GW-046 can go any time. GW-009 is the owner's research and must finish before the Redis tasks are built.

## Open topics

| Topic | State | Link |
|---|---|---|
| Plan Phase 2 before building it: the board has no gateway tasks yet, so the first task breaks Phase 2 into ordered tasks | Decided | [board.md](../board.md): GW-048 |
| Phase 1 Backlog items stay out of Phase 2; the ones required before first deployment (GW-034, GW-043) are listed in the roadmap | Decided | [roadmap.md](../roadmap.md#before-first-deployment) |
| Gateway HTTP stack: Fastify with undici for the upstream call (not raw Node http, not fetch) | Decided | [board.md](../board.md): GW-049 |
| Redis client library: ioredis, shared with BullMQ | Decided | [board.md](../board.md): GW-053 |
| Rate limit design: requests per minute per gateway key, fixed window, one configured limit for now | Decided | [board.md](../board.md): GW-056 |
| Budget enforcement in Phase 2: pricing and cost move from Phase 3; reservation and hard cap; no in-flight tier (ADR 0006 amended in GW-059) | Decided | [board.md](../board.md): GW-057, GW-059 |
| Gateway key cache and provider key handling: Redis cache of encrypted bytes, decrypt per request, admin-api clears the cache | Decided | [board.md](../board.md): GW-054, GW-033 |
| Log events before the worker exists: build the queue producer now | Decided | [board.md](../board.md): GW-055 |
| Gateway error format: OpenAI-shaped errors, `x-should-retry: false` on budget blocks | Decided | [board.md](../board.md): GW-049 |
| Helpers both apps need: copy the logger and shutdown files into the gateway, move the DB error redactor to the db package | Decided | [board.md](../board.md): GW-049, GW-050 |
| Master key rotation moves to "before first deployment"; provider key check on save stays Backlog | Decided | [board.md](../board.md): GW-035, GW-036 |

States and rules: [README.md](../README.md#open-topics).

## Retro

- **Went well:**
- **To improve:**
- **Action:**
