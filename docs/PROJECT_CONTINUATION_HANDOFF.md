# BetPro AI — Project Continuation Handoff

Updated: 2026-07-28
Repository: `alvarogavilan/betpro-ai`
Branch: `main`
Runtime baseline: v88 plus verified post-v88 corrections and golden-path coverage through PR #717; CEO HQ work remains pending in PR #773

GitHub `main`, Cloudflare production, persisted KV state, protected observer evidence and real Telegram/X receipts are authoritative. Chat history is not.

## Mandatory preflight

Before any change inspect the exact `main` tip, every open PR, CI jobs/logs/artifacts, workflows, issues `#249`, `#254`, `#435`, `#492`, `#700` and `#772`, the latest production observers, `GET /api/operations/pick-status` and `GET /api/marketing/x/status`.

Never claim pick delivery without a real private Telegram `messageId` and `chatId`. Never claim X publication or growth without a provider-returned `postId` or independently verified analytics.

## Immutable rules

- Bet365 is mandatory.
- The normal consensus lane requires Bet365 plus at least two distinct real bookmakers with complete fresh quotes.
- Prematch kickoff must be within 24 hours.
- LIVE requires current statistics and fresh exact Bet365 quotes.
- Exact market identity is mandatory: family, selection, line, period and, when applicable, team and player.
- Historical, sporting and market evidence are mandatory.
- Probability, fair price, Value, risks, entry price and alternatives are governed.
- Committee vetoes remain real.
- Shadow Ledger precedes private Telegram review.
- Human review is mandatory.
- Automatic betting and payments remain disabled.
- Never invent odds, statistics, evidence, receipts, post IDs, followers, growth or performance.

## Seven CEO lanes

1. Picks and Telegram: LIVE, prematch and two-leg combinations.
2. Football data: normally three verified seasons, with two as the minimum supported evidence.
3. Marketing and social: truthful, attributable growth only.
4. Lawful library and employee learning.
5. Verified last-minute intelligence.
6. Living Bible and handoff synchronized with confirmed code and production truth.
7. Permanent multitasking, with provider and pick work as P0.

## Governed lifecycle

Every eligible candidate must pass fixture identity, fresh Bet365 price, the applicable Value lane, historical/sporting/market evidence, probability and Value, thesis/risks/alternatives, committee approval without veto, `SHADOW_PENDING_HUMAN_REVIEW`, private Telegram review and persistence of real `messageId` and `chatId`.

No automatic approval, public pick publication, betting or payment execution is allowed.

## Current runtime and provider ownership

- Cloudflare is the only recurring executor allowed to consume provider quotas.
- GitHub observers execute zero provider requests.
- PREMATCH and LIVE execution are separated so they do not compete for the same quota window.
- LIVE uses the deployed Cloudflare schedule and the governed LIVE route.
- PREMATCH uses the governed scheduler route; the temporary minute-level prematch auditor remains disabled.
- Maximum three real provider attempts per governed campaign.
- A first provider 429 stops the remaining LIVE odds batch immediately.
- Real rate-limit metadata and shared cooldown state are persisted.
- The Bet365 fallback is not attempted after a 429; bounded fallback remains limited to supported non-rate-limit capacity failures.

## Prematch acquisition and complete-market analysis

- The Odds API remains the initial prematch source.
- API-Football is an enabled bounded secondary source and uses its standard API base when only the production key is configured.
- Odds-API.io multi-bookmaker recovery is limited to fixtures still missing exact peer depth.
- The rolling window is the next 24 hours and must not truncate tomorrow fixtures at Madrid midnight.
- Exact fixture matching and home/away orientation remain mandatory.
- Canonical identity includes market family, period, line and selection; team and player dimensions are included only for genuinely scoped markets.
- Bookmaker identity is case-normalized so casing differences cannot fragment a real consensus.
- Optional market requests degrade progressively when the account plan rejects a combination.
- Secondary 401/403 responses do not erase already valid consensus; a real 429 pauses work and preserves retry state.
- Correct score, player props and other high-variance markets remain analysis-only unless a dedicated governed model supports them.
- Quote freshness remains governed and may not be weakened to manufacture candidates.

## Value lanes

### Three-bookmaker consensus

- Bet365 plus two distinct complete fresh peers are mandatory.
- Exact family, selection, line, period, team and player identity must match across all houses where those dimensions apply.
- Market no-vig probability, sporting probability, fair price, EV, edge, confidence and risk are governed.
- Existing Value and committee gates remain unchanged.

### `BET365_INDEPENDENT`

This is a separate private-review-only lane for a complete fresh Bet365 market that lacks two exact peer bookmakers. It does not weaken or replace the normal consensus lane.

- Only markets with a dedicated independent score-distribution model are supported.
- At least five recent matches for each team are required.
- Historical, sporting and market evidence plus a complete exact Bet365 price are required.
- A calibration reserve is deducted before Value is calculated.
- Minimum conservative EV: `+2%`.
- Minimum conservative edge: `+1.5` percentage points.
- Maximum disagreement from the Bet365 no-vig anchor: `20` percentage points.
- Draw-no-bet uses settlement-aware EV with push probability.
- Corners, cards and Asian handicaps remain consensus-only until dedicated models exist.
- Committee vetoes, last-minute checks, Shadow Ledger and private review remain mandatory.

## LIVE

- Up to 20 LIVE fixtures may be acquired from one current fixture response.
- Bet365 targets and statistics recovery remain bounded.
- The batch stops after the first provider rate-limit response.
- Exact market, selection, line and period are required across Bet365 and two peers in the normal lane.
- LIVE requires current signals, verified historical evidence, complete sporting and market evidence and committee approval.
- Odds-API.io uses its dedicated LIVE catalogue first, then only documented bounded fallbacks.
- Cached catalogues may identify fixtures during an active cooldown only inside the governed stale-recovery window; cached odds are never treated as fresh quotes.
- Catalogue presence proves analytical coverage only, not a quoted or eligible pick.
- Operational telemetry and First Pick Audit must report acquisition, matching, payload, statistics, signals, quoted markets, Bet365 verification, Value, committee and human-review progression truthfully.
- A candidate is not complete at `COMMITTEE_APPROVED`; `PENDING_HUMAN_REVIEW` or `SHADOW_PENDING_HUMAN_REVIEW` must be explicitly proven.

## Verified end-to-end code evidence

PR #716 added a PREMATCH golden-path regression that drives a realistic three-bookmaker Bet365-verified candidate through the real feed pipeline, intelligence evidence join, committee, canonical proposal, Shadow Ledger persistence and private-review handoff. It reaches `PENDING_HUMAN_REVIEW` and requests private review without bypassing any governed module.

PR #717 added the equivalent LIVE golden-path regression with current statistical signals, a complete three-bookmaker Bet365-verified exact quote, committee approval, `PENDING_HUMAN_REVIEW`, Shadow Ledger persistence and private-review handoff.

These tests prove that no further deterministic code blocker is currently demonstrated in either governed path when complete valid inputs are supplied. Their mocked Telegram receipt values are test fixtures only and are not production delivery evidence.

## Combinations

Exactly two eligible records from distinct fixtures are required. Both legs must already be Bet365-verified and committee-approved in Shadow Ledger. Combined odds remain theoretical until manually verified at Bet365. Private review is mandatory.

## Telegram integrity

A reservation is not delivery. Valid production delivery requires both `messageId` and `chatId` returned by the real private review destination.

- Pick status and delivery use the same private credential resolver.
- Only complete private bot-token/chat pairs are valid.
- The technical alerts channel cannot count as the private review destination.
- Approval/rejection callbacks must use the bot and private chat that originated the review message.
- Fresh pending Shadow Ledger reviews may be reconciled inside the Cloudflare cycle.

## CEO HQ pending in PR #773

PR #773 introduces the first governed, mobile-first executive headquarters. It is not part of `main` until the PR is merged.

### Routes and preview

- Productive router paths in the PR: `GET /ceo` and alias `GET /ceo-hq`.
- Stable branch preview: `https://agent-ceo-hq-v1-betpro-ai-os-dev.k8mwkbp68y.workers.dev/ceo`.
- Exact-head preview verified for commit `1f6314c2b35e0465efda8e7b601902dfb10da732`: `https://9337fd34-betpro-ai-os-dev.k8mwkbp68y.workers.dev/ceo`.
- Cloudflare reported deployment success for that exact head. A preview deployment is not production truth and does not replace GitHub CI.

### Authoritative data sources

- `/api/operations/pick-status`, enriched through the existing observability layer.
- `/api/marketing/x/status`.
- Governed cost input currently defaults to a proposed new monthly cost of `0 €`; this is not an accounting or cash-balance source.

The HQ consumes these sources through internal Worker calls and does not duplicate provider acquisition or decision state.

### Executive behavior

- PREMATCH, LIVE and COMBINATIONS are shown separately with their published nearest blocker and human-review count.
- Telegram pieces and verified receipts are displayed only when exposed by real source fields.
- X is never described as published without a real `postId`.
- X distinguishes a real verified post, an explicitly unconfigured integration and an unavailable source. An unavailable X source elevates Marketing and the overall HQ to `CRITICAL`; an unconfigured integration remains `WATCH` and is not misreported as an outage.
- A failed HTTP response, invalid JSON or invalid object from the central pick-status source is fail-closed: overall, engineering and CTO status become `CRITICAL`, with source and HTTP status retained for diagnosis.
- Missing granular Telegram items are labelled as missing source detail rather than invented.
- The interface is designed for iPhone and avoids mandatory horizontal tables.

### Security and current limitations

- The HQ is read-only.
- `POST`, `PUT`, `PATCH` and other mutating methods are rejected.
- Approval and rejection controls remain disabled.
- Real mutations require CEO authentication, persistent audit, idempotency, CSRF/replay protection and a reversible or compensating state transition.
- No secret, private chat identifier or candidate data may be exposed in public preview evidence.
- The HQ does not activate Telegram, X, betting or payments.
- The HQ does not prove a production pick, Telegram delivery, X publication, income or customer acquisition.

### Validation blocker

Exact-head GitHub Actions run `#1589` (`30314754873`) completed as failure before exposing any executable step, checkout, logs or artifacts. Instrumentation is present to preserve installation and test output once the runner actually starts. Do not call CI green and do not merge solely because Cloudflare Preview is green. Re-evaluate exact-head CI and artifacts before merge.

## Current production truth

- `main` base observed by PR #773 at this checkpoint: `805bba46abb078cf0629ed79dd642b6780d99a5a`.
- Latest merged code-evidence PRs: #716 PREMATCH and #717 LIVE.
- PR #773 is open, mergeable and unmerged; its CEO HQ preview is not production.
- Issues #249 and #254 still contain historical bodies and are not evidence of the current production result.
- The public production endpoints were not readable from the CTO execution network at the earlier checkpoint. This does not prove a Worker outage.
- No current production observer artifact proves a real PREMATCH or LIVE candidate after #717.
- No real production `PENDING_HUMAN_REVIEW`, eligible Shadow Ledger record, private Telegram `messageId`/`chatId`, valid two-leg combination or X `postId` has been verified.
- Dry-run and human review remain required.
- Automatic betting and payments remain disabled.

## Nearest blockers

- PREMATCH: `CURRENT_PRODUCTION_PREMATCH_INPUT_AND_RESULT_NOT_OBSERVED_AFTER_717`.
- LIVE: `CURRENT_PRODUCTION_LIVE_INPUT_AND_RESULT_NOT_OBSERVED_AFTER_717`.
- Shadow Ledger and Telegram: `REAL_PENDING_REVIEW_AND_PRIVATE_RECEIPT_NOT_VERIFIED`.
- Combination: `TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED`.
- X: `REAL_X_POST_ID_NOT_VERIFIED`.
- CEO HQ merge: `EXACT_HEAD_GITHUB_ACTIONS_EXECUTION_NOT_OBSERVED`.

No evidence currently justifies weakening Bet365, freshness, market identity, Value, evidence or committee rules, changing providers, or rotating another campaign merely to generate activity.

## Next verifiable step

Use the first available current source:

1. an exact-head GitHub Actions run that exposes executable steps and diagnostics;
2. a current redacted `/api/operations/pick-status` payload;
3. a current redacted `/api/marketing/x/status` payload;
4. a protected observer issue or artifact generated after PR #717;
5. the next private Telegram exact-status message;
6. a reconciler result proving both Telegram receipt fields.

For PR #773, confirm exact-head CI, inspect artifacts and validate the stable branch preview on iPhone before merge. For PREMATCH, continue from the first specific production blocker in either the normal consensus lane or `BET365_INDEPENDENT`. For LIVE, continue from the first specific production gap among acquisition, catalogue, fixture matching, Bet365 payload, current statistics, generated signals, exact quoted market, Bet365 verification, Value, committee, Shadow Ledger and human review. Correct only that blocker.

## X policy

Complete OAuth credentials are required. Automatic content must be truthful, evidence-backed and governed. A pick post requires human approval. Daily caps, spacing, idempotency, attribution and prohibited-claim controls remain active. Readiness is not publication; success requires a provider-returned `postId`.

## Parallel lanes

Maintain verified two-to-three-season evidence coverage. Last-minute intelligence requires source, freshness and contradiction handling. Library content must be licensed/open or lawfully summarized. Training must retain provenance, objectives and assessment evidence. Bible and handoff changes must reflect confirmed code and production truth.

## GitHub rules

Use focused branches and PRs. Serialize shared provider, decision and publication changes. Inspect artifacts before provider changes. Apply the CI infrastructure exception only after complete independent validation, exact-head green Cloudflare Preview, mergeability confirmation and documented evidence. Never use the exception for an actionable test failure. Recheck production after every merge. Never expose secrets or private candidate information. Never activate automatic betting or payments.