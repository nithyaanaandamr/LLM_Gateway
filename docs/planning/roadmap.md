# Roadmap

| Phase | Goal | Done when |
|---|---|---|
| **0. Foundations** | Repo, tooling, local infra, CI | `pnpm test` and CI pass on an empty app; `pnpm infra:up` works |
| **1. Data and admin core** | Schema, dashboard auth, projects, encrypted provider keys, gateway key issuance | A user can sign up, add a provider key and get a gateway key (via API) |
| **1.5 Structure and guardrails** | Housekeeping before Phase 2, with no behaviour change: written rules for how the code is layered (what each layer may import, how layers talk), checked by ESLint; small Phase 1 leftovers | Breaking any rule in the code structure doc fails CI; a newcomer can find where new code belongs from that doc |
| **2. Gateway hot path** | Fake provider, key lookup and cache, pass-through (one provider, streaming), rate limits, pricing table and cost function (moved from Phase 3), project budgets with reservation and hard cap, log events handed to the queue (producer only), Redis failure mode | A real SDK call works through the gateway and limits are enforced |
| **3. Cold path** | Worker that drains the queue, request log rows with cost, rollups, partial-usage logging, retention | Every request has a log row with correct cost; rollups populate |
| **4. Dashboard** | Key management UI, spend over time, per-key breakdown | Owner can manage keys and see spend; a11y and visual tests pass |
| **5. Proof and hardening** | E2E suite, k6 load test, security pass, README numbers | p95 overhead published in README |
| **6. Deploy** | Mac mini via Cloudflare Tunnel, then AWS with infra-as-code | Live URL; AWS can be built and torn down by command |
| **7. Go backend** | Migrate backend to Go once TS v1 is stable: gateway, then worker, then admin API ([ADR 0002](../decisions/0002-backend-language.md)) | Same test suite passes; k6 comparison vs TS baseline published |

## Before first deployment

Phase 1 Backlog tasks that must be done before anything is deployed ([board.md](board.md)):

- GW-034 Rate limit admin API writes per user
- GW-043 Protect session tokens at rest
- GW-035 Master key rotation (real users' keys get stored at deploy)

Other Phase 1 Backlog tasks (GW-027 to GW-032, GW-037) are picked up when Phase 6 needs them.

## Later (post-v1)

Budget alert emails, audit log of admin actions shown to the user (key created or revoked, provider key set or removed, project deleted, sign-ins; built with alert emails, which use the same events), teams ([ADR 0011](../decisions/0011-project-ownership.md)), second provider, response caching, opt-in prompt logging, dedicated log store.

## Professional nice-to-haves

What a production product would add once real traffic or customers need it. Skipped in v1 on purpose.

| Item | Why it matters | Cost | Notes |
|---|---|---|---|
| Monthly partitions for `logs.request_logs` | Retention drops a whole month instantly instead of deleting rows; smaller indexes per month | Hand-written SQL migrations (Drizzle has no support); a job that creates next month's partition | Primary key already includes `started_at`, so no key change ([data-model.md](../architecture/data-model.md#logsrequest_logs)) |
