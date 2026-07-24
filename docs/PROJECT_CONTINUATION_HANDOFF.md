# BetPro AI — Project Continuation Handoff

Updated: 2026-07-24
Repository: `alvarogavilan/betpro-ai`
Branch: `main`

Always read the exact `main` tip from GitHub immediately before work. Do not embed it permanently because merging this document changes that SHA.

## Source of truth

GitHub, Cloudflare production, persisted KV state, protected observer evidence and real Telegram/X receipts are authoritative. Chat history is not.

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

- The normal feed remains The Odds API.
- The bounded complete-market auditor is `betpro-manual-prematch-market-audit-v42` with KV key `operations:manual-prematch-market-audit:v42`.
- The auditor retains the real Bet365 catalog inside the rolling next-24-hour window; it does not truncate tomorrow fixtures at Madrid midnight.
- It processes at most eight catalog fixtures per minute using one bounded `/odds/multi` request per group.
- It yields on minutes divisible by 15 so it cannot collide with the normal Cloudflare production cycle.
- Peer acquisition order is:
  1. The Odds API regional football feed (`eu,uk`, `h2h`).
  2. API-Football official prematch feed as a bounded secondary source when peer coverage remains incomplete.
  3. Odds-API.io multi-bookmaker recovery only for fixtures still missing two complete peers.
  4. Bet365-only retrieval for fixtures already carrying two complete peers.
- Exact fixture matching and home/away orientation remain mandatory before quotes are merged.
- A fixture is accepted only with Bet365 plus two distinct complete fresh peers in the same canonical market, selection, line and period.
- Governed canonical market families remain `match_winner`, `both_teams_to_score` and `total_goals_over_2_5`; totals other than 2.5 are discarded.
- Quote freshness remains 900 seconds.
- API-Football evidence calls use shared backpressure and bounded retries.
- A 429 preserves the complete pending batch for retry. A provider 401/403 or 422 is classified explicitly and fails closed where mandatory.
- Optional fallback failure cannot discard a fixture that already has two complete peers and a valid Bet365 reference.

### LIVE

- Up to 20 fixtures from one `/fixtures?live=all` response.
- At most 8 Bet365 targets and 2 statistics recoveries.
- Stops after the first provider rate-limit response.
- At most 8 private review handoffs per cycle.
- Exact market, selection, line and period across Bet365 and two peers.
- Minimum edge 3%, expected Value 5%, at least three current signals, verified two-season evidence, complete sporting/market evidence and committee approval.
- Odds-API.io uses its dedicated LIVE catalog first, then documented `status=live` fallback.
- A bounded participant recovery may be used only with unique participant identity, real LIVE status, plausible time, correct orientation and conservative non-ambiguous matching.
- LIVE quote payloads normalize documented Totals and Spread response shapes before exact verification.
- Diagnostics expose aggregate catalog, matched, payload, statistics and verification counts without fixture or candidate identity.

### Combinations

Exactly two eligible records from distinct fixtures are required. Both legs must already be Bet365-verified and committee-approved in Shadow Ledger. Combined odds remain theoretical until manually verified at Bet365. Private review is mandatory.

### Telegram integrity

A reservation is not delivery. A valid delivery requires both `messageId` and `chatId`. Credential selection uses complete token/chat pairs only. Recoverable failures may try the next complete pair. Fresh pending Shadow Ledger reviews can be reconciled inside the Cloudflare cycle.

## Current production configuration

- Deployment marker: `api-football-prematch-peer-fallback-v42-2026-07-24`.
- Governed force campaign: `2026-07-24-api-football-peer-fallback-v42`.
- Maximum three real provider attempts.
- The Odds API default prematch provider.
- Regional peer coverage `eu,uk`; explicit bookmaker list empty so regions remain effective.
- API-Football prematch peer fallback enabled only for the bounded audit.
- Dry-run enabled.
- Private review automation enabled.
- LIVE and combination lanes enabled.
- LIVE scan limit 20; Bet365 LIVE query limit 8.
- Consensus configuration includes `Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway`.
- Cloudflare `*/15` is the normal governed executor.
- Temporary `* * * * *` executes only one bounded prematch-audit batch and becomes inert after terminal state; remove it after the audit result is captured.
- GitHub observers execute zero provider requests.
- Automatic betting and payments disabled.

## Verified progression

- The scheduler `lock_active` defect was fixed and production subsequently reached real providers.
- Evidence backpressure, canonical market normalization and truthful committee blockers were added.
- Duplicate GitHub provider consumption was removed; Cloudflare is the sole scheduled provider executor.
- LIVE acquired and analyzed real fixtures without the former API-Football rate-limit collision.
- Dedicated Bet365 LIVE catalog and bounded participant recovery were added after production showed catalog count zero.
- The prematch auditor examined progressively larger Bet365 catalogs and proved peer acquisition—not Value or Telegram—was the nearest blocker.
- PR #626 removed account mutation as a prerequisite: Odds-API.io supplies Bet365 while real peers are acquired independently.
- PRs #628–#630 broadened regional peer discovery, restored the rolling 24-hour window and prevented empty acquisition from masquerading as market rejection.
- PR #631 added API-Football as a bounded peer source and split fixtures so only incomplete groups use multi-bookmaker recovery.
- Exact-head runtime commit is PR #631 / `3c9cf320bca0901aeae123c9fa654699882b1d0d` before this documentation merge.
- Issues #249 and #254 still have historical bodies; their bodies alone do not prove the v42 result.
- Issue #435 is not delivery proof unless both Telegram receipts are real.
- Issue #492 has no verified X `postId`.
- Public production endpoints are not DNS-resolvable from the CTO execution network at this checkpoint; that does not prove a Worker failure.

## Nearest blockers

- Prematch, Shadow Ledger and Telegram: `POST_631_V42_MULTI_PROVIDER_PREMATCH_RESULT_PENDING`.
- LIVE: `CURRENT_LIVE_RESULT_POST_631_NOT_VERIFIED`.
- Combination: `TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED`.
- X: `REAL_X_POST_ID_NOT_VERIFIED`.

No evidence currently justifies weakening Bet365, bookmaker count, freshness, Value, evidence or committee rules, or rotating another provider campaign before the v42 terminal result.

## Next verifiable step

Use the first available current source:

1. `/api/operations/pick-status` with auditor v42 progress or terminal result;
2. the next private Telegram `ESTADO EXACTO DE PICKS` message;
3. an observer-only issue or artifact produced after PR #631;
4. a reconciler result proving both Telegram receipts.

If v42 obtains Bet365 plus two peers, continue only from its first specific Value/evidence/committee blocker. If it produces a candidate, require Shadow Ledger and both Telegram receipts. If peer acquisition still fails, correct only the exact provider class or join defect. Do not restart the audit merely to generate activity.

## X policy

Complete OAuth credentials are required. Automatic content must be truthful, evidence-backed and governed. `PICK` requires human approval. Daily caps, spacing, idempotency, attribution and prohibited-claim controls remain active. Readiness is not publication; success requires a provider-returned `postId`.

## Parallel lanes

Maintain verified two-to-three-season evidence coverage. Last-minute intelligence requires source, freshness and contradiction handling. Library content must be licensed/open or lawfully summarized. Training must retain provenance, objectives and assessment evidence. Bible and handoff changes must reflect confirmed code and production truth.

## GitHub rules

Use focused branches and PRs. Serialize shared provider, decision and publication changes. Inspect artifacts before provider changes. Apply the CI infrastructure exception only after complete independent validation, exact-head green Cloudflare Preview, mergeability confirmation and documented evidence. Never use the exception for an actionable test failure. Recheck production after every merge. Never expose secrets or private candidate information. Never activate automatic betting or payments.
