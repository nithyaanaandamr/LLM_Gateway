# Sprint 03

- **Dates:** 2026-11-21 to 2026-11-28
- **Goal:** Phase 1.5 structure and guardrails: written rules for how the code is layered, checked by ESLint in CI, plus three small Phase 1 leftovers

## Scope

| ID | Task | Status |
|---|---|---|
| GW-041 | Code structure spec | Done |
| GW-042 | Enforce code boundaries in ESLint | Done |
| GW-045 | Opaque database handle for apps | Done |
| GW-023 | Source maps in `start` and `dev` | Done |
| GW-024 | Move error shape types to `shared` | Done |
| GW-025 | Fix board-bot PITFALLS reference | Done |
| GW-044 | Fix the flaky long-URL error test | Done |

Status is `Open` or `Done`. The board bot sets `Done` after merge.

Order: GW-041 first; GW-042, GW-045 and GW-024 follow its rules. GW-023 and GW-025 can go any time.

## Open topics

| Topic | State | Link |
|---|---|---|
| Phase 1.5 before Phase 2: layer rules and lint guardrails while the code is small, with no behaviour change | Decided | [roadmap.md](../roadmap.md) |
| Sprint scope: structure spec, ESLint boundaries and three small Phase 1 leftovers; readiness route and sign-out failure stay in Backlog | Decided | [board.md](../board.md) |
| Routes call repositories directly; a service file only when the work uses another package or needs 2+ repository calls | Decided | [code-structure.md](../../architecture/code-structure.md#6-route-service-repository) |
| Import rules checked by ESLint (core `no-restricted-imports` plus `eslint-plugin-import-x`): apps never import apps, no Drizzle in app runtime code, test helpers only in tests, browser-safe `shared` entry, no import cycles | Decided | [ADR 0014](../../decisions/0014-code-layers-and-boundary-lint.md) |
| Apps get an opaque database handle, so app code can't run queries | Decided | [ADR 0014](../../decisions/0014-code-layers-and-boundary-lint.md) |

States and rules: [README.md](../README.md#open-topics).

## Retro

- **Went well:**
  - The code structure is written down ([code-structure.md](../../architecture/code-structure.md), [ADR 0014](../../decisions/0014-code-layers-and-boundary-lint.md)) and 21 rules say how each is enforced. The GW-042 import rules fail CI when broken; GW-045 makes app queries a compile error.
  - The owner chose to remove the "known exceptions" instead of listing them; the small code fixes shipped in the same PR as the spec.
  - Review caught real gaps before merge: 38 untested rule groups, a dashboard block missing the Drizzle ban, a pointer parser that let typos through. A sweep that drops each group from each block now shows 0 survivors.
  - Docs cite file and symbol names, not line numbers, so they don't go stale.
- **To improve:**
  - Parallel PRs conflicted in `board.md`, `code-structure.md` and `PITFALLS.md` after each merge; the owner had to ask for conflict fixes three times.
  - A force-push after a rebase was blocked; the stack had to be repaired with merge commits.
  - A Junior ran Prettier from a package folder twice, despite the rule.
  - A PR retargeted to `main` gets no CI until a new commit is pushed.
- **Action:**
  - Reverse-merge: when PRs are open in parallel, merge each earlier PR's branch into the later ones (and `main`) so conflicts show while the PRs are open. Use normal merges and normal pushes, never rebase plus force-push.
  - After retargeting a PR to `main`, push a merge commit so CI runs.
  - GW-042 makes Prettier leave Markdown alone from any folder, so the Prettier slip can no longer damage docs.
