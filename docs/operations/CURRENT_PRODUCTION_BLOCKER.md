# Current Production Blocker

Updated: 2026-07-30

## Closed 2026-07-30: rotated The Odds API key — credit economics and API-Football comparison

Owner rotated `BETPRO_THE_ODDS_API_KEY` (fresh 500-credit plan). Validated with real production data, via a single controlled dry-run scan (issue `#254`, run [`30513747561`](https://github.com/alvarogavilan/betpro-ai/actions/runs/30513747561); instrumentation added in #792, reverted in #793 immediately after the reading) — no repeated scans.

**Key validated**: 200 status on every `/sports/`, `/sports/{key}/events`, `/sports/{key}/odds/` call attempted — no 401/403. Confirmed working.

**Real credit cost model** (measured directly, not estimated): the `/sports/` listing call and every `/sports/{key}/events` discovery call cost **0 credits** (confirmed: `x-requests-used` stayed constant across dozens of both successful- and failed-shape calls). Only a **successful** `/sports/{key}/odds/` call costs credits — **exactly 6 credits each**, confirmed identically across 2 independently observed real cycles (30→60 used, in increments of exactly +6 per successful odds call, 5 successful calls per cycle matching `oddsSportLimit=5`).

| `BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT` | Credits / cycle | Cycles/day (code-defined adaptive cadence: 5 overnight × 120min + 7 day × 60min + 28 peak × 15min, Madrid time) | Credits / 30-day month |
|---|---|---|---|
| 5 (current default) | 30 | 40 | **36,000** |
| 10 | 60 | 40 | **72,000** |
| 20 (ceiling) | 120 | 40 | **144,000** |

Against the **500-credit/month plan**, even the current limit of 5 needs **72× the available budget** for the code's own designed cadence. At the actual measured rate, the fresh 500-credit key would exhaust in **under 14 cycles (~8-9 hours at full designed cadence)** even without raising anything. **`BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT` must not be raised** — 10 or 20 only worsen an already 72×-undersized plan.

**Real bookmaker-coverage sample** (9 real events, 32 distinct market/line groups that hit `insufficient_bookmakers` this cycle): 22 groups had exactly 1 valid (complete-selection) bookmaker, 10 had exactly 2, **0 reached the 3-bookmaker threshold**. Bookmakers actually seen: Pinnacle (12 occurrences), Coolbet (8), 1xBet (8), Nordic Bet (3), Betsson (3), BetOnline.ag (3), BetAnyThing (3), Matchbook (1), Bet365 (1 — confirming Bet365 is rarely present in The Odds API's `eu,uk` regional data for these events). **Conclusion: an explicit `BETPRO_THE_ODDS_API_BOOKMAKERS` list would not help** — the same bookmakers already appear via `regions=eu,uk`; the real fragmentation is that different bookmakers quote different exact lines/handicaps (20/32 rejected groups were `asian_handicap`), not that the wrong brands are being queried. Relaxing line-exactness to fix this would violate the immutable "exact fixture/market identity never relaxed" rule, so this is not a safe minimal change either — no config change was applied.

**API-Football comparison** (same 2 real events, via the existing `fetchApiFootballThirdBookmaker()`, shared backpressure queue, not metered against The Odds API key): API-Football matched both real fixtures and found **12–13 complete-h2h bookmakers per event** — far exceeding the 3-bookmaker requirement — but **all of them were stale** (~4.1–4.4 hours old at request time, vs. the 15-minute freshness ceiling `MAX_THIRD_QUOTE_AGE_MS` already enforced in that module). Sample is 2 events from one competition tier (Brazil Série B) at one point in time — not enough to confirm whether API-Football's odds update cadence is fresher for higher-profile competitions or at different times of day.

**New defect discovered, not yet fixed** (out of scope for this investigation, flagged for a future focused PR): in this same real cycle, **100% of the 51 `/sports/{key}/events` discovery calls failed with HTTP 422** (0 succeeded) — the events actually received (`eventsReceived: 9`) came entirely from the 5 successful `/odds/` calls' own embedded event data, not from the dedicated events-discovery step at all. Also, `duplicate_opportunity` (84 of 176 rejected opportunities, tied with `insufficient_bookmakers` at 84) is now a rejection reason of equal weight to the one under investigation — previously invisible at the tiny (n=1 event) samples earlier in this investigation.

**Decision on primary/fallback architecture (A/B/C/D)**: evidence supports **neither a clean A (API-Football primary) nor a full D (no evidence)** — it's genuinely mixed: The Odds API gives fresh but bookmaker-thin data; API-Football gives bookmaker-rich but (in this sample) stale data. The dominant, fully-proven blocker is not provider choice at all — it's that **the current plan is ~72×-288× undersized for the code's own designed request cadence**, which must be resolved (upgrade, or a real reduction in scan frequency/scope) before a provider-architecture decision can even be tested at realistic volume.

**No functional or config change applied.** No identity, consensus, `MIN_VALID_BOOKMAKERS`, Bet365, Value, committee, or threshold logic touched.

## Closed 2026-07-30 (earlier): PREMATCH volume — The Odds API quota vs. pipeline filter

Question closed with real production evidence (no inference): is PREMATCH's low `eventsReceived` count explained by The Odds API's request quota, by the `MIN_VALID_BOOKMAKERS` consensus gate, or both?

**Real quota reading** (captured via a one-time instrumented `/sports/` call, then reverted — see #788/#790; source: issue `#254`, run [`30509557765`](https://github.com/alvarogavilan/betpro-ai/actions/runs/30509557765), immediately following a forced real cycle in run [`30509282251`](https://github.com/alvarogavilan/betpro-ai/actions/runs/30509282251)):

| Field | Value |
|---|---|
| `x-requests-used` | `499` |
| `x-requests-remaining` | `1` |
| Contracted plan (used + remaining) | `500` |
| Used | **99.8%** |
| Remaining margin | **0.2%** (1 request) |

This is a single reading (the first ever taken — no prior real value existed to diff against), captured immediately after the `/sports/` discovery call inside the same forced PREMATCH cycle that produced `eventsReceived: 1`.

**Confirmed: both a quota effect and a separate, independent pipeline filter are real, not either/or.**

- **Quota effect**: `fetchActiveTheOddsApiFootball()` (`src/ingestion/the-odds-api-active-football.js`) spends 1 request on `/sports/`, then attempts up to `scanLimit` (default 40) further `/sports/{key}/events` requests to discover fixtures, then up to `oddsSportLimit` (default 5) odds requests. With only 1 request left in the account immediately after the first call, only one of those ~40 subsequent discovery calls could succeed before the account started receiving `429`s (each per-sport call is wrapped in try/catch and degrades to `eventRequestFailures`/`oddsRequestFailures` rather than aborting the cycle) — fully consistent with a single discovered event per cycle instead of a full daily football calendar.
- **Separate pipeline filter, confirmed independently**: the same forced cycle's real result showed `rejectionReasons: [{reason: "insufficient_bookmakers", count: 3}]`. This is `buildMarketConsensus()` in `src/ingestion/feed-pipeline.js:57` rejecting 3 market-identity groups from the one event that did get through, because fewer than `MIN_VALID_BOOKMAKERS = 3` distinct bookmaker brands quoted that market — a bookmaker-coverage gate, unrelated to request-count quota. This matches this project's own prior, code-proven finding (see the discarded-hypotheses history: PREMATCH's dominant loss point is the consensus gate, upstream of Bet365 identity).

**Conclusion**: `eventsReceived: 1` is **not fully explained by quota exhaustion alone**. Quota exhaustion caps how many sports/events get scanned per cycle (the dominant volume constraint); the `MIN_VALID_BOOKMAKERS=3` consensus gate is a second, independent filter that would still reject most of whatever additional events a healthier quota let through, unless bookmaker coverage per event also improves.

**Recommendation** (infrastructure decision, explicitly deferred — no functional change made):

1. **Do not raise `BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT`** (5→20 or any increase) until the quota constraint is resolved — it would exhaust the last request immediately and risk a full account-level rate-lock for the rest of the billing cycle.
2. Three options, in no particular order, none applied here: (a) upgrade The Odds API plan tier: (b) reduce real-request consumption elsewhere until the cycle resets (e.g. lower `BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT`, less frequent PREMATCH runs); (c) wait for the plan's monthly reset. The exact reset date is not known from any evidence gathered here — it requires checking The Odds API account/billing dashboard directly, which is outside what production telemetry can confirm.
3. Even once quota is resolved, expect `insufficient_bookmakers` to keep rejecting most PREMATCH candidates until bookmaker coverage per event (currently defaulting to `regions=eu` when `BETPRO_THE_ODDS_API_BOOKMAKERS` isn't set) reliably returns 3+ distinct real bookmaker brands per market — a separate, already-identified investigation thread, not opened further here.

## Current runtime-bearing main

Main SHA: `d53d5d95b6ff348e3ce79e00d9de4a0faa1144fa`

The current runtime includes the governed prematch, LIVE and two-leg combination lanes through PR `#545`:

- prematch uses the fresh market-discovery lane and no longer spends API-Football quota as a fallback;
- the legacy cron is disabled so it cannot compete with governed LIVE scans;
- LIVE joins verified two-season historical profiles and preserves fixture identity;
- exact LIVE lines remain Bet365-first and require at least two additional real bookmakers with fresh quotes;
- up to five ranked, already Bet365-verified positive-Value lines can be checked against one consensus payload, preserving the original ranking and provider budget;
- eligible candidates still pass through committee vetoes, `PENDING_HUMAN_REVIEW`, Shadow Ledger and private Telegram review;
- combinations remain exactly two distinct fixtures and show only a theoretical multiplied price until the final combined Bet365 quote is manually verified.

## Latest readable production evidence

The protected issue bodies and watcher artifacts currently available are older than the runtime above:

- issue `#249` still exposes run `29785079431`, which predates the current prematch and review architecture;
- issue `#254` still exposes run `29779888317`, with zero LIVE fixtures analysed and `API_FOOTBALL_RATE_LIMITED`;
- issue `#492` contains no provider-returned X `postId` and no independently verified follower analytics.

Both read-only production endpoints were opened again after `#545`:

- `GET /api/operations/pick-status`
- `GET /api/marketing/x/status`

The Workers hostname did not resolve from the CTO execution network. Therefore the absence of readable status is not evidence that the Cloudflare cron did or did not produce a candidate.

## Nearest confirmed blocker

`CURRENT_PRODUCTION_STATUS_UNREADABLE`

The nearest blocker is now observability: there is no readable production result generated by the current runtime. The older API-Football minute-limit artifact must not be treated as proof that the same blocker still exists after PRs `#538`–`#545`.

No current evidence proves any of the following:

- a prematch or LIVE candidate reached `PENDING_HUMAN_REVIEW`;
- a new Shadow Ledger record was written;
- a private Telegram review produced real `messageId` and `chatId` values;
- a two-leg combination review was delivered;
- X returned a real `postId` or attributable growth analytics.

## Safety boundary

BetPro AI must not respond to missing observability by inventing fixtures, odds, statistics, provider results, Telegram receipts, X posts or performance. It must not weaken Bet365, three-bookmaker consensus, freshness, probability, Value, evidence, committee vetoes or human review. Automatic betting and payments remain disabled.

## Next verifiable action

1. Read `/api/operations/pick-status` from a network that resolves the Workers hostname, or inspect the next private Telegram lane-status message generated by the current runtime.
2. Confirm the served deployment is at least runtime SHA `d53d5d95b6ff348e3ce79e00d9de4a0faa1144fa`.
3. If a real Telegram receipt exists, preserve only receipt-presence proof publicly and confirm Álvaro received the private review message.
4. If no receipt exists, identify the first current lane blocker from prematch/LIVE counts, provider error, exact-line consensus diagnostics, historical evidence join and private-review result.
5. Correct only that observed blocker in a focused PR.
6. For X, require complete OAuth and a provider-returned `postId`; do not claim publication or growth from readiness alone.
7. Continue non-conflicting two-to-three-season data, last-minute intelligence, lawful library, training and Bible work without consuming protected pick-provider quota.
