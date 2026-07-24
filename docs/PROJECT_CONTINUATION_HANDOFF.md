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
- Exact market identity across the three bookmakers: family, selection, line, period and, when applicable, team and player.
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
- The bounded complete-market auditor is `betpro-manual-prematch-market-audit-v43`; its comprehensive matrix is persisted at `operations:comprehensive-prematch-market-analysis:v1`.
- The auditor retains the real Bet365 catalog inside the rolling next-24-hour window and does not truncate tomorrow fixtures at Madrid midnight.
- It processes bounded groups and yields on minutes divisible by 15 so it cannot collide with the normal Cloudflare production cycle.
- API-Football acquisition paginates up to 250 events and 10 pages per date.
- The Odds API requests `h2h,totals,btts,spreads` and degrades progressively when the account plan rejects an optional market combination.
- A secondary provider 401/403 does not terminate the catalog scan. Only a real 429 pauses and preserves the pending batch for retry.
- Exact fixture matching and home/away orientation remain mandatory before quotes are merged.
- A fixture is eligible only with Bet365 plus two distinct complete fresh peers in the same canonical identity.
- Canonical identity includes market family, period, line, selection, team and player where applicable. Complementary handicap perspectives are normalized without mixing different lines.
- The complete analysis can retain 1X2, double chance, draw-no-bet, Asian/European handicaps, goal lines and periods, BTTS, team goals, corners, cards, shots, shots on target, offsides, fouls, saves, score/margin and player props when real providers supply them.
- Governed candidate generation includes conservative families such as 1X2, DNB, double chance, compatible handicaps, totals by exact line/period, team goals, corners and cards.
- Correct score, player props and other high-variance families remain analysis-only and cannot become automatically publishable.
- Quote freshness remains 900 seconds.
- API-Football evidence calls use shared backpressure and bounded retries.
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
- Operational telemetry is `betpro-pick-lanes-status-v13` and forces a fresh private status receipt through its current idempotency key.
- LIVE diagnostics expose aggregate catalog events, query targets, matched fixtures, payload fixtures, recovered statistics and verified candidates without fixture or candidate identity.
- The same status also persists and reports the complete configured LIVE market catalogue: definitions, variants/selections, families, periods, generated signals, quoted markets and Bet365-verified markets.
- The current governed catalogue contains 35 market definitions and 178 variants across goals, result, handicap, corners, cards, shots and players, with LIVE, full-match, first-half and second-half periods. Catalogue presence is analysis coverage, not proof of a quoted or eligible pick.

### Combinations

Exactly two eligible records from distinct fixtures are required. Both legs must already be Bet365-verified and committee-approved in Shadow Ledger. Combined odds remain theoretical until manually verified at Bet365. Private review is mandatory.

### Telegram integrity

A reservation is not delivery. A valid delivery requires both `messageId` and `chatId` from the private review destination.

- Pick status and pick delivery use the same private credential resolver.
- Only complete private bot-token/chat pairs are valid.
- The technical alerts channel cannot count as the private review destination.
- Recoverable failures may try the next complete private pair.
- Approval/rejection callbacks are routed through the bot and private chat that originated the review message.
- Fresh pending Shadow Ledger reviews can be reconciled inside the Cloudflare cycle.

## Current production configuration

- Deployment marker: `complete-prematch-market-private-review-v43-2026-07-24`.
- Governed force campaign: `2026-07-24-complete-market-private-review-v43`.
- Operational pick-lane status: `betpro-pick-lanes-status-v13`.
- Maximum three real provider attempts.
- The Odds API default prematch provider.
- Regional peer coverage `eu,uk`; configured markets `h2h,totals,btts,spreads` with plan-aware degradation.
- API-Football bounded prematch peer fallback enabled.
- Dry-run enabled.
- Private review automation enabled.
- LIVE and combination lanes enabled.
- LIVE scan limit 20; Bet365 LIVE query limit 8.
- Consensus configuration includes `Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway`.
- Cloudflare `*/15` is the normal governed executor.
- Temporary `* * * * *` executes only one bounded prematch-audit batch and becomes inert after terminal state; remove it after the v43 result is captured.
- GitHub observers execute zero provider requests.
- Automatic betting and payments disabled.

## Verified progression

- The scheduler `lock_active` defect was fixed and production subsequently reached real providers.
- Evidence backpressure, canonical market normalization and truthful committee blockers were added.
- Duplicate GitHub provider consumption was removed; Cloudflare is the sole scheduled provider executor.
- LIVE acquired and analyzed real fixtures without the former API-Football rate-limit collision.
- Dedicated Bet365 LIVE catalog and bounded participant recovery were added after production showed catalog count zero.
- PRs #626–#631 separated Bet365 from peer acquisition, restored the rolling 24-hour window and added bounded multi-provider peer recovery.
- Production then confirmed 172 Bet365 events but v42 remained at cursor 0 because optional multi-bookmaker recovery returned 401/403.
- PR #633 removed that false terminal condition, expanded the bounded complete-market analysis and enforced true private Telegram routing.
- PR #633 exact-head Cloudflare Preview was green: build `ce9716f2-d7e2-4fd4-98e7-b5ca18e6b74f`.
- PR #633 GitHub Actions run `30089514307`, job `89469365332`, failed before creating steps (`steps=null`) and produced no actionable logs; the documented infrastructure exception was applied only after independent validation and mergeability confirmation.
- PR #635 added truthful complete LIVE market-coverage telemetry without changing any provider, threshold, committee, Bet365, publication, betting or payment rule.
- PR #635 exact-head Cloudflare Preview was green: build `8d98f19b-c443-47e1-8365-8f10b88f1cad`.
- PR #635 GitHub Actions run `30093159546`, job `89480985795`, failed before creating executable steps (`steps=null`) and produced no artifacts. The documented exception was applied after syntax validation, exact-head Preview and mergeability confirmation.
- Issues #249 and #254 still have historical bodies; their bodies alone do not prove the v43 or v13 result.
- Issue #435 is not delivery proof unless both Telegram receipts are real.
- Issue #492 has no verified X `postId`.
- Public production endpoints are not readable from the CTO execution network at this checkpoint; that does not prove a Worker failure.

## Nearest blockers

- Prematch, Shadow Ledger and Telegram: `POST_633_V43_COMPLETE_MARKET_RESULT_PENDING`.
- LIVE: `POST_635_V13_LIVE_MARKET_COVERAGE_RESULT_PENDING`.
- Combination: `TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED`.
- X: `REAL_X_POST_ID_NOT_VERIFIED`.

No evidence currently justifies weakening Bet365, bookmaker count, freshness, Value, evidence or committee rules, or rotating another provider campaign before the current v43/v13 result.

## Next verifiable step

Use the first available current source:

1. `/api/operations/pick-status` with auditor v43 progress or terminal result and LIVE v13 coverage;
2. the next private Telegram `ESTADO EXACTO DE PICKS` message;
3. an observer-only issue or artifact produced after PR #635;
4. a reconciler result proving both Telegram receipts.

For LIVE, catalogue definitions and variants only prove analytical coverage. Continue from the first specific gap among catalog events, fixture matches, payloads, current statistics, generated signals, quoted markets and Bet365-verified markets. For prematch, if v43 obtains Bet365 plus two peers, continue only from its first specific Value/evidence/committee blocker. If either lane produces a candidate, require Shadow Ledger and both private Telegram receipts. Do not restart an audit merely to generate activity.

## X policy

Complete OAuth credentials are required. Automatic content must be truthful, evidence-backed and governed. `PICK` requires human approval. Daily caps, spacing, idempotency, attribution and prohibited-claim controls remain active. Readiness is not publication; success requires a provider-returned `postId`.

## Parallel lanes

Maintain verified two-to-three-season evidence coverage. Last-minute intelligence requires source, freshness and contradiction handling. Library content must be licensed/open or lawfully summarized. Training must retain provenance, objectives and assessment evidence. Bible and handoff changes must reflect confirmed code and production truth.

## GitHub rules

Use focused branches and PRs. Serialize shared provider, decision and publication changes. Inspect artifacts before provider changes. Apply the CI infrastructure exception only after complete independent validation, exact-head green Cloudflare Preview, mergeability confirmation and documented evidence. Never use the exception for an actionable test failure. Recheck production after every merge. Never expose secrets or private candidate information. Never activate automatic betting or payments.
