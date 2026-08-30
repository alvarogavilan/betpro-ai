# BetPro AI — Video Intelligence cycle 2026-08-30 / 01

## Production truth checked first

- `main`: `8b551a9b0f2e199d35c2c63fd6b2e91f93b6c4f9` at the start of this cycle.
- Cloudflare build for that SHA: successful; Version ID `e0167a36-b866-4e23-88c3-61e5bf5e8f38`.
- Latest authoritative persisted LIVE funnel available in GitHub before this cycle: `12 fixtures -> 125 Bet365 catalog events -> 2 matched fixtures -> 0 Bet365 payloads -> 0 statistics -> 0 marketSignals`, nearest blocker `ODDS_API_IO_RATE_LIMITED` / missing usable payload. This evidence predates the current Video Intelligence-only SHA, so it is used only to identify the first unresolved stage, not as proof of a current pick state.
- No current evidence in this cycle proves a new `PENDING_HUMAN_REVIEW` candidate.

## Research scope

Public/legal video discovery in English, Spanish/Portuguese-oriented search terms and adjacent public video/podcast sources. Videos remain discovery sources; no transcript replication.

## Finding 1 — HTTP 429 / Retry-After / exponential backoff

Discovery sources:
- SystemDR — `How to Implement Exponential Backoff & Retry Logic (Rate-Limit Handling, 429, 5xx)`.
- LearnThatStack — `How API Rate Limiting Actually Works and How to Build Your Own`.

Independent corroboration:
- HTTP/MDN semantics for `Retry-After` on 429.
- Current BetPro `odds-api-io-bet365-live-adapter.js`.

BetPro verification result:
- Adapter already reads `x-ratelimit-reset` and `retry-after`.
- It persists cooldown state in KV.
- It treats daily-quota exhaustion specially and can wait until the provider reset/midnight boundary.
- During cooldown, the LIVE prefetch path uses bounded cache instead of repeatedly hammering the provider.

Decision: **REJECTED_AS_DUPLICATE_IMPLEMENTATION**. No production code change. This prevents a redundant P0 patch.

## Finding 2 — xG / shot quality rather than raw shot count

Discovery/corroboration sources:
- Stats Perform public xG explainer video.
- Footure DATA FOOTURE xG episode (Portuguese).
- Soccermatics / David Sumpter material on shot geometry and xG modelling.

Hypothesis: when legitimate event data includes shot context, shot-quality features should improve LIVE probability calibration beyond raw shots/shots-on-target.

Frozen experiment contract:
- baseline: current LIVE model/features;
- treatment: baseline + legally sourced shot-quality proxy/xG fields;
- primary metrics: Brier score and log loss;
- market metric: exact-market Value and short-horizon post-signal price movement;
- evaluation: frozen OOS/prospective only;
- no production promotion without stable improvement and unchanged hard gates.

State: **EXPERIMENT_READY**, downstream only.

## Finding 3 — xG+ / pre-shot dangerous opportunity

Source: Wharton Moneyball, `Rethinking How We Measure Soccer Performance` (2026-07-08), discussing XG+ and the limitation that classic xG observes only shots and can miss dangerous opportunities that never become shots.

Hypothesis: a conservative pre-shot opportunity proxy (only from legitimate available event/tracking fields) may add information in LIVE periods where classic xG is sparse.

Frozen test:
1. define proxy before seeing holdout results;
2. compare baseline vs baseline+proxy;
3. Brier/log-loss calibration by score/minute/game-state bucket;
4. verify incremental Value after no-vig market consensus;
5. test short-horizon market movement after signal;
6. reject if effect disappears OOS or is provider/league specific without stable replication.

State: **EXPERIMENT_READY**. It cannot solve the current missing Bet365 payload stage, so it must not delay P0.

## P0 conclusion

No video-derived P0 code change survived the evidence gate in this cycle. The most directly relevant engineering technique (429/backoff) is already implemented. The current earliest unresolved production stage remains obtaining a usable fresh Bet365 LIVE payload after fixture/catalog matching. Therefore no gate, freshness threshold, bookmaker-depth rule or provider purchase was changed.

## Next research priority

Search specifically for public engineering material on API request coalescing/single-flight, cache stampede prevention, quota-aware scheduling and provider-specific live-feed prefetch timing. Promote only if current BetPro code lacks the mechanism and a focused test can prove fewer redundant provider calls without serving data older than 900 seconds.
