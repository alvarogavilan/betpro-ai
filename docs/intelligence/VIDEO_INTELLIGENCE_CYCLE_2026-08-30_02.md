# BetPro AI — Video Intelligence cycle 2026-08-30 / 02

## Production truth checked first

- Current `main`: `4692a47d348bfc3735bd44ddfb9178fc42fc3b39`.
- Cloudflare production Version ID already recorded for this main: `1be9d4eb-7115-451d-beab-f10c953d6585`.
- The Odds-API.io `/odds/multi` batching change is deployed, but this research cycle found no newer persisted production proof yet showing `oddsBatchRequests > 0` on a real LIVE cycle.
- Therefore the earliest unresolved P0 stage remains matched LIVE fixture -> usable fresh Bet365 payload. No new `PENDING_HUMAN_REVIEW` is claimed.

## Discovery cluster — request coalescing / cache stampede

Public video and conference material reviewed as discovery sources included single-flight/request coalescing, thundering-herd prevention, cache promises and retry-storm avoidance. Independent engineering references confirm that collapsing identical work is a legitimate way to protect constrained upstream services.

BetPro decision: **RESEARCH_ONLY** for generic single-flight. The current repository did not provide enough production evidence that simultaneous duplicate requests for the exact same LIVE event are the dominant 429 cause, so no generic mutex/lock layer is promoted from video evidence alone.

## P0 finding — provider-native multi-event odds batching

Authoritative provider documentation independently corroborated a stronger and directly applicable mechanism:

- Odds-API.io exposes `/v3/odds/multi` for up to 10 event IDs in one request.
- The provider states that this counts as one request.
- Its best-practices documentation explicitly recommends the multi-odds endpoint instead of one `/odds` request per event when multiple events are required.

Repository verification found a concrete gap: the previous LIVE consensus prefetch queried `/v3/odds` one matched event at a time on cache misses.

### Hypothesis

For N matched uncached LIVE events where `1 < N <= 10`, replacing N individual `/odds` calls with one `/odds/multi` call reduces provider request consumption while preserving the same event identities, bookmaker set, Bet365 requirement, payload cache hard-age, rate-limit cooldown and downstream pick gates.

### Implementation state

**DEPLOYED — production verification pending.**

PR #1236 is merged into current main `4692a47d348bfc3735bd44ddfb9178fc42fc3b39`; Cloudflare production Version ID `1be9d4eb-7115-451d-beab-f10c953d6585`.

The focused change batches up to 10 matched uncached LIVE event IDs, preserves Bet365 and Bet365-only capability fallback, preserves <=15 minute payload-cache hard age, preserves 429/cooldown fail-closed behavior, preserves provider-request budgeting and adds `oddsBatchRequests` observability.

Production success is not claimed until a real LIVE cycle proves `oddsBatchRequests > 0` and shows the resulting downstream funnel.

## New deduplicated finding — context-adjusted xG / shot activity

Discovery source:
- ciao.football — `Expected Goals (xG) in Football / Soccer: xG Explained` (YouTube, 2023-10-18). Discovery use only: xG estimates shot-quality probability and should not be reduced to raw shot count.

Independent corroboration:
- Skripnikov, Cemek & Gillman (2026), `Adjusting expected goals (xG) and shots on target for game context in soccer`, minute-by-minute 2017–2023 top-five-European-league data.
- Maia et al. (2023), `Stochastic modelling of football matches`, where dynamic in-game regressors improve predictive power and red cards / score state materially alter goal intensity.
- Badiella et al. (2022), 1,826 elite matches, finding dismissals significantly change scoring rates with interactions involving score difference, time and team strength.

### Hypothesis

Raw LIVE xG, shots and shots-on-target should not be interpreted as context-free momentum. Losing, leading, red-card state and match minute change attacking behaviour. BetPro should test a frozen context-adjustment layer using only legitimately available fields: minute/stoppage phase, score difference, red-card differential and timing, home/away, pre-match team-strength prior and current xG/shot-quality/SOT features.

Primary question: does context-adjusted attacking intensity improve probability calibration and exact-market Value prediction versus the current raw LIVE features?

### Frozen experiment contract

1. Baseline: existing LIVE probability/signal model.
2. Treatment: baseline plus pre-registered context-adjusted xG/SOT intensity features.
3. Freeze definitions before holdout results.
4. Primary metrics: Brier score, log loss and reliability by minute/score/red-card buckets.
5. Market metrics: exact same market/selection/line no-vig Value and fixed 30s/60s/120s price-movement diagnostics.
6. Require OOS/prospective improvement across multiple leagues; reject unstable or single-league effects unless replicated.
7. Never bypass Bet365, >=3 bookmakers, <=900s freshness, evidence, committee, Shadow Ledger or human review.

State: **EXPERIMENT_READY — downstream only**.

## Safety and P0 decision

No changes to Bet365 mandatory, minimum 3 valid bookmakers, quote freshness <=900 seconds, exact identity, positive Value, evidence, committee vetoes, Shadow Ledger, human review, publication controls, betting or payments.

No new video-derived infrastructure patch is justified in this cycle. The P0 production change remains the already-deployed multi-event batching. The next required evidence is a real LIVE production cycle from Version ID `1be9d4eb-7115-451d-beab-f10c953d6585` proving whether `oddsBatchRequests > 0` advances the funnel beyond matched fixture -> missing Bet365 payload / rate limit.