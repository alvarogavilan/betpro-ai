# Current Production Blocker

Updated: 2026-07-30

## Closed 2026-07-30: PREMATCH volume — The Odds API quota vs. pipeline filter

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
