# BetPro AI — Project Continuation Handoff

Updated: 2026-07-23
Repository: `alvarogavilan/betpro-ai`
Branch: `main`

Always read the exact `main` tip from GitHub immediately before work. Do not embed it permanently because merging this document changes that SHA.

## Source of truth

GitHub, Cloudflare production, protected workflow evidence, persisted KV state and real Telegram/X receipts are authoritative. Chat history is not.

Before any change inspect `main`, all open PRs, CI jobs/logs/artifacts, workflows, issues `#249`, `#254`, `#435` and `#492`, the latest production observers, `GET /api/operations/pick-status` and `GET /api/marketing/x/status`.

Never claim pick delivery without real private Telegram `messageId` and `chatId`. Never claim X publication or growth without a provider-returned `postId` or independently verified analytics.

## Immutable rules

- Bet365 mandatory.
- Bet365 plus at least two distinct real bookmakers with complete fresh quotes.
- Prematch kickoff within 24 hours.
- LIVE requires current statistics and fresh exact Bet365 quotes.
- Exact market, selection, line and period across the three bookmakers.
- Historical, sporting and market evidence mandatory.
- Probability, fair price, Value, risks, entry price and alternatives governed.
- Committee vetoes remain real.
- Shadow Ledger before private Telegram review.
- Human review mandatory.
- Automatic betting and payments disabled.
- No invented odds, statistics, evidence, receipts, post IDs, followers or performance.

## Seven CEO lanes

1. Picks and Telegram: LIVE, prematch and two-leg combinations.
2. Football data: normally three verified seasons, with two as minimum supported evidence.
3. Marketing and social: truthful attributable growth.
4. Lawful library and employee learning.
5. Verified last-minute intelligence.
6. Living Bible and handoff synchronized with code.
7. Permanent multitasking, with provider and pick work as P0.

## Governed lifecycle

Every eligible candidate must pass fixture identity, fresh Bet365 plus two complete fresh peers, historical/sporting/market evidence, probability and Value, thesis/risks/alternatives, committee approval without veto, `SHADOW_PENDING_HUMAN_REVIEW`, private Telegram review and persistence of real `messageId` and `chatId`.

No automatic approval, public pick publication, betting or payment execution is allowed.

## Current runtime

### Prematch

- The Odds API is the acquisition provider.
- API-Football is reserved for LIVE, statistics and directed historical/sporting evidence.
- Quote freshness is 900 seconds.
- API-Football evidence calls use shared backpressure and bounded retries.
- The Odds API can perform one bounded selected-bookmaker recovery when the first payload lacks Bet365 plus two complete peers.
- Governed canonical market families are only `match_winner`, `both_teams_to_score` and `total_goals_over_2_5`.
- Provider aliases such as `btts` and `total_goals` are converted to those canonical names for every bookmaker.
- Totals other than 2.5 and non-governed markets are discarded before the consensus validator.
- Selected-bookmaker recovery reuses the same canonical multi-market normalizer and can recover complete 1X2, BTTS or total 2.5 consensus.
- API-Football third-bookmaker completion remains restricted to incomplete 1X2 recovery; a complete BTTS or total 2.5 consensus does not consume that quota.
- Consensus still requires Bet365 plus two complete bookmakers within the same canonical market and selection set.

### LIVE

- Up to 20 fixtures from one `/fixtures?live=all` response.
- At most 8 Bet365 targets and 2 statistics recoveries.
- Stops after the first provider rate-limit response.
- At most 8 private review handoffs per cycle.
- Exact market, selection, line and period across Bet365 and two peers.
- Minimum edge 3%, expected Value 5%, at least three current signals, verified two-season evidence, complete sporting/market evidence and committee approval.

### Combinations

Exactly two eligible records from distinct fixtures are required. Both legs must already be Bet365-verified and committee-approved in Shadow Ledger. Combined odds remain theoretical until manually verified at Bet365. Private review is mandatory.

### Telegram integrity

A reservation is not delivery. A valid delivery requires both `messageId` and `chatId`. Credential selection uses complete token/chat pairs only. Recoverable failures may try the next complete pair. Fresh pending Shadow Ledger reviews can be reconciled inside the Cloudflare cycle.

## Current production configuration

- The Odds API prematch provider.
- Dry-run enabled.
- Private review automation enabled.
- LIVE and combination lanes enabled.
- LIVE scan limit 20.
- Bet365 LIVE query limit 8.
- Cloudflare `*/15` is the sole scheduled provider executor.
- GitHub observes persisted redacted status at minutes 7/22/37/52 through `GET /api/operations/pick-status`.
- The GitHub observer has no `push` trigger and executes zero provider requests.
- Automatic betting and payments disabled.
- Governed force campaign `2026-07-23-canonical-recovery-truthful-status-v19`.
- Maximum three real provider attempts.
- Pick-lane diagnostic contract `betpro-pick-lanes-status-v8`.

PR `#601` prevents quota/cooldown cycles with no provider call from consuming governed attempts. PR `#602` canonicalizes the three governed prematch families across Bet365 and peer bookmakers. PR `#605` applies the same canonical multi-market logic to selected-bookmaker recovery, preserves Bet365 plus two complete peers, and ensures unsupported-market noise cannot hide a real governed blocker. PR `#607` removes the duplicate GitHub provider consumer. None of these changes relaxes a pick gate.

## Verified progression

- The scheduler `lock_active` defect was fixed.
- A real The Odds API cycle later returned one event and three opportunities.
- Evidence backpressure and peer-bookmaker recovery were added.
- v17 proved that real provider attempts were preserved and executed.
- The first observed v17 acquisition returned 1 event and 65 real quote rows, but all were rejected as `unknown_market` because provider family names did not match pipeline family names.
- PR `#602` corrected the base canonical mapping and launched v18.
- PR `#605` corrected the remaining selected-recovery path, aligned regression tests with governed markets, rotated truthful status to v8 and launched v19.
- The first verified v19 Telegram status reported prematch skipped by `adaptive_cadence`, LIVE attempted with zero fixtures and blocker `API_FOOTBALL_RATE_LIMITED`, and combination blocked by `TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED`.
- Inspection proved that Cloudflare and `.github/workflows/production-verified-live-pick-watch.yml` both triggered provider work at `*/15`; the workflow also triggered another remote scan after every relevant `push`.
- PR `#607` converted that workflow to observer-only status collection, removed the `push` trigger, removed `/api/admin/live/radar/verified-scan`, removed the 90-second recheck and moved observation to minutes 7/22/37/52.
- PR `#607` exact-head Cloudflare Preview was green: build `6f20a4b1-2df9-438a-bfc2-e328f1f14491`.
- Its GitHub Actions run `29988591111`, job `89145948849`, failed before starting steps with no logs; the documented infrastructure exception was applied after 2/2 independent Node tests, successful YAML parsing and mergeability confirmation.
- PR `#607` merged as `84696cbf7a066d737d34fbd7c57f4334b61bfea4`.
- Issues `#249` and `#254` may still show historical bodies until the first observer-only workflow run updates them.
- Issue `#435` is not proof unless both Telegram receipts are real.
- Issue `#492` has no verified X `postId`.
- The production endpoints were not independently readable from the CTO execution network at this checkpoint; that does not prove a Worker failure.

## Nearest blocker

`POST_WATCHER_DECONFLICTION_CLOUDFLARE_RESULT_PENDING`

The duplicate scheduled provider consumer is removed. No safe evidence currently justifies changing Bet365, bookmaker count, freshness, probability, Value, evidence, committee, Shadow Ledger, Telegram or rotating campaign v19 before the next Cloudflare result is available.

## Next verifiable step

Use the first available source after PR `#607`:

1. the next private Telegram `ESTADO EXACTO DE PICKS` message from the Cloudflare cycle;
2. `/api/operations/pick-status` showing the next v19 provider result, `forceScan`, pick lanes v8 and receipt-presence booleans;
3. the observer-only issue/artifact proving `watcherMode: observer_only` and `providerRequestsExecuted: 0`;
4. a reconciler result proving both Telegram receipts.

If the next Cloudflare-only cycle still reports `API_FOOTBALL_RATE_LIMITED`, connect LIVE fixture acquisition and matched-statistics recovery to the existing shared API-Football backpressure queue. Do not weaken any pick gate. If v19 produces a candidate, require Shadow Ledger and both Telegram receipts before declaring success.

## X policy

Complete OAuth credentials are required. Automatic content must be truthful, evidence-backed and governed. `PICK` requires human approval. Daily caps, spacing, idempotency, attribution and prohibited-claim controls remain active. Readiness is not publication; success requires a provider-returned `postId`.

## Parallel lanes

Maintain verified two-to-three-season evidence coverage. Last-minute intelligence requires source, freshness and contradiction handling. Library content must be licensed/open or lawfully summarized. Training must retain provenance, objectives and assessment evidence. Bible and handoff changes must reflect confirmed code and production truth.

## GitHub rules

Use focused branches and PRs. Serialize shared provider, decision and publication changes. Inspect artifacts before provider changes. Apply the CI infrastructure exception only after complete independent validation, exact-head green Cloudflare Preview, mergeability confirmation and documented evidence. Never use the exception for an actionable test failure. Recheck production after every merge. Never expose secrets or private candidate information. Never activate automatic betting or payments.
