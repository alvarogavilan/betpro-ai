# BetPro AI — Project Continuation Handoff

Updated: 2026-07-25
Repository: `alvarogavilan/betpro-ai`
Branch: `main`

Always read the exact `main` tip from GitHub immediately before work. GitHub, Cloudflare production, persisted KV state, protected observer evidence and real Telegram/X receipts are authoritative. Chat history is not.

## Mandatory preflight

Before any change inspect `main`, all open PRs, CI jobs/logs/artifacts, workflows, issues `#249`, `#254`, `#435` and `#492`, the latest production observers, `GET /api/operations/pick-status` and `GET /api/marketing/x/status`.

Never claim pick delivery without real private Telegram `messageId` and `chatId`. Never claim X publication or growth without a provider-returned `postId` or independently verified analytics.

## Immutable rules

- Bet365 mandatory.
- The normal consensus lane requires Bet365 plus at least two distinct real bookmakers with complete fresh quotes.
- Prematch kickoff within 24 hours.
- LIVE requires current statistics and fresh exact Bet365 quotes.
- Exact market identity: family, selection, line, period and, when applicable, team and player.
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

Every eligible candidate must pass fixture identity, fresh Bet365 price, the applicable Value lane, historical/sporting/market evidence, probability and Value, thesis/risks/alternatives, committee approval without veto, `SHADOW_PENDING_HUMAN_REVIEW`, private Telegram review and persistence of real `messageId` and `chatId`.

No automatic approval, public pick publication, betting or payment execution is allowed.

## Current runtime

### Prematch acquisition and complete-market audit

- The normal feed remains The Odds API.
- The bounded complete-market auditor is `betpro-manual-prematch-market-audit-v43`; its comprehensive matrix is persisted at `operations:comprehensive-prematch-market-analysis:v1`.
- The auditor retains the real Bet365 catalog inside the rolling next-24-hour window and does not truncate tomorrow fixtures at Madrid midnight.
- The temporary every-minute auditor is disabled in production after it was proven to compete with LIVE for the same provider capacity.
- Cloudflare `*/15` is the sole scheduled provider executor.
- API-Football acquisition paginates up to 250 events and 10 pages per date.
- The Odds API requests `h2h,totals,btts,spreads` and degrades progressively when the account plan rejects an optional market combination.
- A secondary provider 401/403 does not terminate the catalog scan. Only a real 429 pauses and preserves the pending batch for retry.
- Exact fixture matching and home/away orientation remain mandatory before quotes are merged.
- Canonical identity includes market family, period, line, selection, team and player where applicable.
- The complete analysis can retain 1X2, double chance, draw-no-bet, Asian/European handicaps, goal lines and periods, BTTS, team goals, corners, cards, shots, shots on target, offsides, fouls, saves, score/margin and player props when real providers supply them.
- Correct score, player props and other high-variance families remain analysis-only unless a dedicated governed model explicitly supports them.
- Quote freshness remains 900 seconds.
- API-Football evidence calls use shared backpressure and bounded retries.

### Value lanes

#### 1. Three-bookmaker consensus lane

- Bet365 plus two distinct complete fresh peers remain mandatory.
- Exact family, selection, line, period, team and player identity is required across all three houses.
- Market no-vig probability, sporting probability, fair price, EV, edge, confidence and risk are all governed.
- Existing Value and committee gates remain unchanged.

#### 2. `BET365_INDEPENDENT` lane

This is a separate private-review-only lane for a complete fresh Bet365 market that lacks two exact peer bookmakers. It does not weaken or replace the normal consensus lane.

- Supported only where an independent score-distribution model exists: match winner, double chance, draw-no-bet, goal half-lines, team-goal half-lines, BTTS, first/last team to score, odd/even, clean sheet and win-to-nil.
- Requires at least five recent matches for each team.
- Requires historical, sporting and market evidence plus a complete exact Bet365 price.
- Uses an independent sporting probability and deducts an explicit calibration reserve before Value is calculated.
- Minimum conservative expected Value: `+2%`.
- Minimum conservative edge: `+1.5` percentage points.
- Maximum disagreement between the independent model and the Bet365 no-vig anchor: `20` percentage points.
- Draw-no-bet uses settlement-aware EV with push probability.
- Corners, cards and Asian handicaps remain consensus-only until dedicated independent statistics and settlement models exist.
- Every review candidate must expose `valueLane` and market-depth metadata.
- Committee vetoes, last-minute checks, Shadow Ledger and private human review remain mandatory.
- No certainty claim, minimum-odds shortcut, automatic publication, betting or payment is allowed.

### LIVE

- Up to 20 fixtures from one `/fixtures?live=all` response.
- At most 8 Bet365 targets and 2 statistics recoveries.
- Stops after the first provider rate-limit response.
- At most 8 private review handoffs per cycle.
- Exact market, selection, line and period across Bet365 and two peers.
- Minimum edge 3%, expected Value 5%, at least three current signals, verified two-season evidence, complete sporting/market evidence and committee approval.
- Odds-API.io uses its dedicated LIVE catalog first, then documented `status=live` fallback.
- Bounded participant recovery requires unique participant identity, real LIVE status, plausible time, correct orientation and conservative non-ambiguous matching.
- Operational telemetry is `betpro-pick-lanes-status-v14`.
- Catalogue presence proves analytical coverage only, not a quoted or eligible pick.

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

- Deployment marker: `stop-prematch-audit-live-provider-collision-v48-2026-07-25`.
- Governed force campaign: `2026-07-25-stop-prematch-audit-live-provider-collision-v48`.
- Operational pick-lane status: `betpro-pick-lanes-status-v14`.
- Maximum three real provider attempts.
- The Odds API default prematch provider.
- Regional peer coverage `eu,uk`; configured markets `h2h,totals,btts,spreads` with plan-aware degradation.
- API-Football bounded prematch peer fallback enabled.
- Dry-run enabled.
- Private review automation enabled.
- LIVE and combination lanes enabled.
- LIVE scan limit 20; Bet365 LIVE query limit 8.
- Consensus configuration includes `Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway`.
- Cloudflare `*/15` is the sole governed provider executor.
- `BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED=false`; the temporary `* * * * *` trigger has been removed.
- GitHub observers execute zero provider requests.
- Automatic betting and payments disabled.

## Verified progression

- The scheduler `lock_active` defect was fixed and production subsequently reached real providers.
- Evidence backpressure, canonical market normalization and truthful committee blockers were added.
- Duplicate GitHub provider consumption was removed; Cloudflare is the sole scheduled provider executor.
- LIVE acquired and analyzed real fixtures without the former API-Football rate-limit collision.
- Dedicated Bet365 LIVE catalog and bounded participant recovery were added after production showed catalog count zero.
- The rolling 24-hour prematch window, bounded multi-provider peer recovery and exact complete-market audit are active.
- True private Telegram routing requires complete private credentials and real receipt identifiers.
- PR #640 added exact market-depth telemetry and bounded retry behavior.
- PR #641 added the conservative `BET365_INDEPENDENT` Value lane while preserving the normal three-bookmaker lane.
- PR #641 exact-head Cloudflare Preview was green: build `d1980c90-2e04-41dd-9656-202bbc360eec`.
- PR #641 GitHub Actions run `30143405034`, job `89640850489`, failed before creating executable steps (`steps=null`) and produced no artifacts. The documented infrastructure exception was applied only after independent validation, exact-head Preview and mergeability confirmation.
- PR #643 removed the temporary minute-level prematch executor after production architecture showed it competed with LIVE for shared provider capacity.
- PR #643 exact-head Cloudflare Preview was green: build `9f210a2c-4fa1-4418-b4d6-3fe54cc9fc97`.
- PR #643 GitHub Actions run `30151298619`, job `89662016812`, failed before executable steps (`steps=null`) and produced no actionable logs or artifacts. The documented infrastructure exception was applied only after exact-diff validation, exact-head Preview and mergeability confirmation.
- Issues #249 and #254 still have historical bodies; their bodies alone do not prove the v48/v14 result.
- Issue #435 is not delivery proof unless both Telegram receipts are real.
- Issue #492 has no verified X `postId`.
- Public production endpoints are not readable from the CTO execution network at this checkpoint; that does not prove a Worker failure.

## Nearest blockers

- Prematch, Shadow Ledger and Telegram: `POST_643_V48_CLEAN_GOVERNED_CYCLE_RESULT_PENDING`.
- LIVE: `POST_643_V48_LIVE_RESULT_PENDING`.
- Combination: `TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED`.
- X: `REAL_X_POST_ID_NOT_VERIFIED`.

No evidence currently justifies weakening Bet365, freshness, Value, evidence or committee rules, or rotating another provider campaign before the first clean v48 result.

## Next verifiable step

Use the first available current source:

1. `/api/operations/pick-status` with current prematch v48 and LIVE v14 results;
2. the next private Telegram `ESTADO EXACTO DE PICKS` message;
3. an observer-only issue or artifact produced after PR #643;
4. a reconciler result proving both Telegram receipts.

For prematch, continue from the first specific blocker in either the normal consensus lane or `BET365_INDEPENDENT`. For LIVE, continue from the first specific gap among catalog events, fixture matches, payloads, current statistics, generated signals, quoted markets and Bet365-verified markets. If either lane produces a candidate, require Shadow Ledger and both private Telegram receipts. Do not restart an audit merely to generate activity.

## X policy

Complete OAuth credentials are required. Automatic content must be truthful, evidence-backed and governed. `PICK` requires human approval. Daily caps, spacing, idempotency, attribution and prohibited-claim controls remain active. Readiness is not publication; success requires a provider-returned `postId`.

## Parallel lanes

Maintain verified two-to-three-season evidence coverage. Last-minute intelligence requires source, freshness and contradiction handling. Library content must be licensed/open or lawfully summarized. Training must retain provenance, objectives and assessment evidence. Bible and handoff changes must reflect confirmed code and production truth.

## GitHub rules

Use focused branches and PRs. Serialize shared provider, decision and publication changes. Inspect artifacts before provider changes. Apply the CI infrastructure exception only after complete independent validation, exact-head green Cloudflare Preview, mergeability confirmation and documented evidence. Never use the exception for an actionable test failure. Recheck production after every merge. Never expose secrets or private candidate information. Never activate automatic betting or payments.
