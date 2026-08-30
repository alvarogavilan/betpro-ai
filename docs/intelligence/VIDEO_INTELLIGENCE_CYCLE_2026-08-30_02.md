# BetPro AI — Video Intelligence cycle 2026-08-30 / 02

## Production truth checked first

- `main` at research start: `29cd79e37507247151af5bc0aaddb29b22e7e913`.
- Cloudflare production build for that SHA: successful; Version ID `22c877c2-2887-43ff-b89e-53a6c087e3a8`.
- The latest authoritative persisted LIVE funnel available before this cycle still identifies the first unresolved stage as fresh Bet365 LIVE payload recovery after fixture/catalog matching; no new `PENDING_HUMAN_REVIEW` is claimed by this research cycle.

## Discovery cluster — request coalescing / cache stampede

Public video and conference material reviewed as discovery sources included single-flight/request coalescing, thundering-herd prevention, cache promises and retry-storm avoidance. Independent engineering references confirm that collapsing identical work is a legitimate way to protect constrained upstream services.

BetPro decision: **RESEARCH_ONLY** for generic single-flight. The current repository did not provide enough production evidence that simultaneous duplicate requests for the exact same LIVE event are the dominant 429 cause, so no generic mutex/lock layer is promoted from video evidence alone.

## P0 finding — provider-native multi-event odds batching

Authoritative provider documentation independently corroborated a stronger and directly applicable mechanism:

- Odds-API.io exposes `/v3/odds/multi` for up to 10 event IDs in one request.
- The provider states that this counts as one request.
- Its best-practices documentation explicitly recommends the multi-odds endpoint instead of one `/odds` request per event when multiple events are required.

Repository verification found a concrete gap: the current LIVE consensus prefetch queried `/v3/odds` one matched event at a time on cache misses.

### Hypothesis

For N matched uncached LIVE events where `1 < N <= 10`, replacing N individual `/odds` calls with one `/odds/multi` call will reduce provider request consumption by up to N:1 while preserving the same event identities, bookmaker set, Bet365 requirement, payload cache hard-age, rate-limit cooldown and downstream pick gates.

### Implementation state

**PRODUCTION_CANDIDATE — PR #1236, pending production verification.**

The focused change:

- batches up to 10 matched uncached LIVE event IDs;
- preserves Bet365 in every governed consensus request;
- preserves Bet365-only capability fallback;
- preserves the existing <=15 minute payload-cache hard age;
- preserves 429/cooldown fail-closed behavior;
- preserves the provider request budget, now counting a batch as one provider odds request;
- retains the existing single-event path only as a bounded compatibility fallback for non-rate-limit multi failures;
- adds `oddsBatchRequests` observability.

Focused tests were added for one-request/three-event batching, capability fallback and the LIVE integration contract. GitHub Actions again failed before startup, so it is not counted as a test pass. Cloudflare independently compiled and deployed the PR preview successfully (Version ID `c89f6cfe-e1e8-4ac4-91a2-df2be787bf61`).

## Safety and promotion gate

No changes to:

- Bet365 mandatory;
- minimum 3 valid bookmakers;
- quote freshness <=900 seconds;
- exact fixture/market/selection/line identity;
- positive Value requirement;
- historical/sporting/market evidence;
- committee vetoes;
- Shadow Ledger;
- human review;
- automatic betting/payments (remain disabled).

Promotion requires a real post-deploy LIVE cycle showing that the new batch path executes and materially reduces provider requests and/or advances the funnel beyond the previous missing-payload/429 stage. A compile-successful preview alone is not proof of production improvement.

## Downstream research

xG/shot quality, pre-shot opportunity, red-card/substitution game state, Brier/log-loss calibration and short-horizon price movement remain frozen downstream experiments only. They must not delay P0 payload recovery.
