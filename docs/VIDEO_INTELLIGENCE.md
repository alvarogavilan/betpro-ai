# BetPro AI — Video Intelligence

Purpose: treat public/legal video as discovery only, deduplicate ideas, corroborate them independently, and turn useful ideas into measurable hypotheses without bypassing governed pick controls.

## Non-negotiable LIVE contract

- Bet365 exact and fresh is mandatory.
- Minimum 3 exact bookmakers on the same market/selection/line/period is mandatory.
- Quote freshness <= 900 seconds.
- Positive Value/model output, current LIVE stats, historical/sporting/market evidence, committee approval, Shadow Ledger and human review remain mandatory.
- No fabricated inputs, no guaranteed-profit systems, no martingales/chasing, no automatic betting, no new paid API without explicit authorization.

## Dedup register

### VI-2026-08-30-08A — Rate-limit control as part of LIVE state machine
Status: corroborated / production-compatible / no new spend.

Discovery theme: engineering videos and talks on 429 handling, exponential backoff, jitter, cache-first reads and narrowing hot polling.

Independent corroboration:
- odds-api.net documentation: treat 429 as a control signal; honor Retry-After; exponential backoff with jitter; narrow polling breadth; preserve freshness timestamps.
- GoalDir documentation: distinguishes daily quota from short-window burst limits and exposes Retry-After on 429.

Measured hypothesis: cache-first + bounded backoff should increase matched-fixture -> odds-payload conversion per provider request without increasing stale-quote acceptance. Primary metrics: payloadFixtures/providerRequests, 429 rate, quoteAgeMs, matchedFixtures, verifiedCandidates.

Production note: previous BetPro P0 work already implemented batching/cache/cooldown. Do not duplicate unless a fresh exact-main cycle proves a new N>0->0 at the provider boundary.

### VI-2026-08-30-08B — Odds movement must be recorded as time series, not a single snapshot
Status: experiment only.

Discovery theme: market-microstructure/odds-movement videos.

Independent corroboration:
- Scorio documents tick-level price history and movers as explicit primitives.
- odds-api.net recommends storing as-of timestamps and snapshot/delta state so stale prices remain visible.

Frozen hypothesis: for a candidate already passing all existing gates, short-horizon Bet365 movement plus cross-book dispersion may improve calibration over static price alone. Evaluate only OOS/prospectively with Brier score, log loss, calibration slope/intercept and realized closing/next-snapshot movement. No production weight until validated.

### VI-2026-08-30-08C — LIVE xG/SOT must be contextualized by game state
Status: experiment only; previously discovered, retained as deduplicated hypothesis.

Hypothesis: scoreline, red-card state and substitutions can change the interpretation of raw xG/SOT/pressure. Compare contextualized features vs raw signals on frozen OOS/prospective samples using Brier/log loss/calibration. No gate change.

## Current P0 policy correction

PR #1258 restored mandatory LIVE Bet365 + >=3 bookmaker consensus after #1257 reintroduced peer-optional behavior. Issue #837 was updated so the authoritative policy cannot silently regress again.

## Current evidence discipline

The old persisted production snapshot (12 LIVE fixtures -> 125 Bet365 catalog events -> 2 exact matches -> 0 payload fixtures, nearest blocker ODDS_API_IO_RATE_LIMITED) predates current main. It is historical context only. The next engineering change must be driven by a fresh exact-current-main production cycle and its first N>0 -> 0 cut.
