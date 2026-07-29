# Current Production Blocker

Updated: 2026-07-29

## Current runtime-bearing main

Main SHA: `35bab148016ff82e0498ea36466e96be5516d818`
Deployment id (Cloudflare, opaque UUID — not a git SHA): `5a749eb8-bd66-4d03-bc48-6d10f5194808`

Runtime includes, in order, `#779` (LIVE Bet365 query-limit config drift), `#786` (redacted LIVE Bet365 diagnostics), `#787` (LIVE Bet365 team-name normalization fix).

## Phase closed 2026-07-29: PREMATCH volume and LIVE identity investigation

This phase set out to answer, with production evidence only (no inference): why does PREMATCH produce almost no candidates despite a full daily market, and why does LIVE lose most fixtures to Bet365 identity matching. It is now formally closed. This section is the permanent reference — do not re-run this investigation from scratch; start from here.

### Bugs actually fixed

- **`#779`** — `BETPRO_LIVE_BET365_QUERY_LIMIT` had drifted to `4` in `wrangler.toml` against the code-level ceiling `MAX_BET365_QUERY_LIMIT=8` in `src/operations/live-radar-verified-scan.js`. Config-only, restored to `8`. Confirmed via production evidence: of 12 LIVE fixtures/cycle, 8 (67%) were being excluded at `query_target_selection` before Bet365 was even queried, matching `queryLimit=4` exactly.
- **`#786`** — added redacted, admin-only diagnostics (`bet365SignalDiagnostics`, `bet365PayloadDiagnostics`, `candidateFilterCascade`, `verificationTrace`/`verificationTraceEntries`) to distinguish real matching failures from legitimate abstention. Non-functional (observability only), but it is what made `#787`'s root cause provable instead of guessed.
- **`#787`** — `src/ingestion/odds-api-io-bet365-live-adapter.js`'s `normalizeName()` club-type noise-word list was missing several real abbreviations observed verbatim in production Bet365 catalog data (`nk, fk, sk, ofk, pfc, bk, ac, as, cd, ud, sv, vfb, tsv, mtk, if, umf, ca, rc, dbk, kf`), causing false `BET365_LIVE_EVENT_NOT_FOUND` for club-prefixed team names (e.g. `NK Celje`, `Kolding IF`, `UMF Njarðvík`, `CA Tembetary`, `RC Recreativo`). Fixed by extending the noise-word list only — the existing equal-length exact-match branch then resolves these 5 of 6 known real cases once the prefix is stripped. **The `contiguousMultiTokenAlias` two-token floor on the shorter side was deliberately left untouched** (see "do not re-investigate" below) — a first attempt at relaxing it for "distinctive" single tokens was self-caught via `test/odds-api-io-live-team-alias.test.js`'s pre-existing `'does not accept a one-token alias'` test and reverted in a separate commit before merge. The 6th known case (`Corinthians` vs `Corinthians SP`, where `SP` is a state qualifier, not a club-type word) still correctly requires that floor and remains unmatched — this is correct behavior, not a residual bug.

### Discarded hypotheses

- **"PREMATCH's problem is Bet365 identity, like LIVE."** Disproved by direct code trace: `src/ingestion/feed-pipeline.js`'s `runFeedPickPipeline` calls `normalizeFeed` (which runs `buildMarketConsensus`, enforcing `MIN_VALID_BOOKMAKERS=3`) strictly before `enrichWithBet365`, and `enrichWithBet365` only ever receives `normalized.accepted`. Anything rejected by the multi-bookmaker consensus check never reaches Bet365 at all. PREMATCH's dominant loss point is upstream of identity, not identity itself.
- **"LIVE_LANE_DISABLED means the LIVE lane is permanently off."** This is an artifact of `pickLanes`' adaptive-cadence-gated view recomputed at request time, not the real state of the last scheduler run. The same production issue (#254) showed `pickLanes.live.enabled:false` in one poll and `enabled:true, attempted:true` (with a real, different blocker) less than an hour later. Do not read a single `pickLanes` snapshot as proof the LIVE lane is disabled.
- **"Relaxing the single-token alias floor for 'distinctive' tokens is safe."** Disproved by the project's own pre-existing regression test. This was never merged.

### Metrics that actually changed

Two independent real PREMATCH scheduler cycles were observed, ~2h apart:

| Cycle | `lastRunAt` (UTC) | eventsReceived | opportunitiesAccepted | opportunitiesRejected | picksReadyForReview |
|---|---|---|---|---|---|
| 1 | 2026-07-29T06:07:20.494Z | 1 | 0 | 3 | 0 |
| 2 | 2026-07-29T08:07:40.055Z | 1 | 0 | 3 | 0 |

Identical across two independent ticks — this is not a one-off sample, it is the observed steady state. No LIVE cycle with `fixturesReceived > 0` has occurred since `#787` merged, so `#787`'s real-world impact on `BET365_LIVE_EVENT_NOT_FOUND` counts, payload/markets/committee-reaching candidates, or `picksReadyForReview` **remains unmeasured** — not because the fix is unproven at the unit level (it is, with fail-before/positive/negative-collision tests), but because no real LIVE fixture has yet reached the matching stage to exercise it.

### Blockers that were NOT bugs

- **Zero LIVE fixtures in most observed cycles** — low real-world football activity in the observed hours (UTC morning), not a system defect.
- **`API_FOOTBALL_RATE_LIMITED`** (observed in cycle 2, `pickLanes.live.nearestBlocker`) — an external provider rate limit, upstream of Bet365 matching entirely (`bet365QueryTargets:0`, `matches:0` because `fixturesReceived:0`). Not an identity defect, not caused by `#787`, and not evidence against it.
- **`LIVE_LANE_DISABLED`** — see discarded hypotheses above.

### New instrumentation installed for future investigations

- `GET /api/admin/live/radar/matching-diagnostics` (`BETPRO_ADMIN_TOKEN`-gated, `src/operations/live-bet365-matching-diagnostics-admin.js`, added in `#759`): `matches[]`, `queryTargets`/`queryTargetDetails` (with team identity), `catalogEvents`/`catalogEventDetails`, `pipelineTrace`/`pipelineTraceSummary`, `verificationTrace`, `scheduler.rejectionReasons`.
- Per-fixture pipeline tracing (`#760`, `src/operations/live-radar-verified-scan.js`'s `bet365PipelineTrace`/`bet365PipelineTraceSummary`): classifies each LIVE fixture's exact loss stage — `query_target_selection`, `matching`, `bet365_payload`, `markets_received`, or fully alive.
- `bet365SignalDiagnostics`/`bet365PayloadDiagnostics`/`candidateFilterCascade` (`#786`, `src/intelligence/bet365-live-quote-normalizer.js` and `src/intelligence/live-radar-bet365-verifier.js`): distinguishes legitimate signal abstention from propagation error.
- `src/operations/pick-status-observability.js`'s `observability.funnel`/`cycleBlockers`/`nearestBlocker`/`downstreamNotEvaluated` (pre-existing, `pick-status-observability-v1`): every field is computed instantaneously per cycle — **there are no cumulative/24h counters anywhere in the system.** Any future investigation wanting historical trend data must sample repeatedly over time (as this phase did) or add new persistence; do not assume any endpoint already aggregates history.

### Parts of the pipeline that do not need re-investigating absent a demonstrated regression

- **`feed-pipeline.js`'s ordering** (`normalizeFeed`/consensus before `enrichWithBet365`) — structural, proven by code, not by inference. PREMATCH volume work should start from "consensus gate blocks Bet365" as an established fact, not re-derive it.
- **`contiguousMultiTokenAlias`'s two-token floor on the shorter side** (`odds-api-io-bet365-live-adapter.js`) — deliberate, tested (`test/odds-api-io-live-team-alias.test.js`). Do not propose relaxing it again without a new, specific real-production false-negative case that the current noise-word list does not already cover.
- **The club-noise word list extended in `#787`** — covers all 6 known real cases from this phase's evidence gathering (5 fixed, 1 correctly left unmatched). Do not repeat this specific investigation unless a *new* real `BET365_LIVE_EVENT_NOT_FOUND` case surfaces with a club-prefix/suffix not in the current list.
- **`MIN_VALID_BOOKMAKERS=3`'s position in the pipeline** (before Bet365) — settled. Whether the *value* `3` itself should change is a product decision explicitly deferred to a future phase; it was not authorized for this phase and no code change was made.

## Nearest confirmed blockers (as of 2026-07-29T08:16Z)

- **PREMATCH**: `insufficient_bookmakers` at `buildMarketConsensus` (`MIN_VALID_BOOKMAKERS=3`), before Bet365 is ever consulted. 100% of processed candidates rejected here in both observed real cycles (1 received, 3 rejected each time, 0 reached Bet365).
- **LIVE**: no single stable blocker — alternates between zero real-world fixtures, external provider rate limiting (`API_FOOTBALL_RATE_LIMITED`), and (historically, now partially fixed by `#787`) Bet365 identity mismatch. `#787`'s effect on the identity component specifically remains unmeasured for lack of a real LIVE cycle with fixtures reaching the matching stage.

## Immutable rules

- Bet365 is mandatory.
- The normal lane requires Bet365 plus two distinct real bookmakers with complete fresh exact-market quotes.
- PREMATCH must be within 24 hours.
- LIVE requires current statistics and fresh exact market identity.
- Historical, sporting, market and verified last-minute evidence remain mandatory.
- Exact fixture/team identity, Value thresholds and committee rules are never relaxed to produce more candidates.

## Safety boundary

BetPro AI must not respond to missing observability or missing candidates by inventing fixtures, odds, statistics, provider results, Telegram receipts, X posts or performance. It must not weaken Bet365, three-bookmaker consensus, freshness, probability, Value, evidence, committee vetoes or human review. Automatic betting and payments remain disabled.

## Next verifiable action

1. Continue observing real LIVE cycles until one has `fixturesReceived > 0` and reaches the Bet365 matching stage, to finally measure `#787`'s real-world impact on `BET365_LIVE_EVENT_NOT_FOUND`.
2. Continue observing real PREMATCH cycles to confirm whether `eventsReceived=1`/`opportunitiesRejected=3` is a stable daily pattern or varies with time of day / market calendar.
3. Any decision to change `MIN_VALID_BOOKMAKERS` itself is a product decision for a future phase, not a continuation of this one — it requires explicit authorization and is not implied by anything in this document.
