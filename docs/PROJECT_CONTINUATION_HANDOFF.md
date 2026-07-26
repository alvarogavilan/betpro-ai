# BetPro AI — Project Continuation Handoff

Updated: 2026-07-26
Repository: `alvarogavilan/betpro-ai`
Branch: `main`
Runtime baseline: v88

GitHub `main`, Cloudflare production, persisted KV state, protected observer evidence and real Telegram/X receipts are authoritative. Chat history is not.

## Mandatory preflight

Before any change inspect the exact `main` tip, every open PR, CI jobs/logs/artifacts, workflows, issues `#249`, `#254`, `#435`, `#492` and `#700`, the latest production observers, `GET /api/operations/pick-status` and `GET /api/marketing/x/status`.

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

## Current runtime — v88

### Scheduling and provider ownership

- Cloudflare is the only recurring executor allowed to consume provider quotas.
- GitHub observers execute zero provider requests.
- PREMATCH and LIVE execution are separated so they do not compete for the same quota window.
- LIVE uses the deployed Cloudflare schedule and the governed LIVE route.
- PREMATCH uses the governed scheduler route; the temporary minute-level prematch auditor remains disabled.
- Maximum three real provider attempts per governed campaign.
- A first provider 429 stops the remaining LIVE odds batch immediately.
- Real rate-limit metadata and shared cooldown state are persisted.
- The Bet365 fallback is not attempted after a 429; bounded fallback remains limited to supported non-rate-limit capacity failures.

### Prematch acquisition and complete-market analysis

- The Odds API remains the initial prematch source.
- API-Football is an enabled bounded secondary source where configured.
- Odds-API.io multi-bookmaker recovery is limited to fixtures still missing exact peer depth.
- The rolling window is the next 24 hours and must not truncate tomorrow fixtures at Madrid midnight.
- Exact fixture matching and home/away orientation remain mandatory.
- Canonical identity includes market family, period, line, selection, team and player where applicable.
- Optional market requests degrade progressively when the account plan rejects a combination.
- Secondary 401/403 responses do not erase already valid consensus; a real 429 pauses work and preserves retry state.
- Correct score, player props and other high-variance markets remain analysis-only unless a dedicated governed model supports them.
- Quote freshness remains governed and may not be weakened to manufacture candidates.

### Value lanes

#### Three-bookmaker consensus

- Bet365 plus two distinct complete fresh peers are mandatory.
- Exact family, selection, line, period, team and player identity must match across all houses.
- Market no-vig probability, sporting probability, fair price, EV, edge, confidence and risk are governed.
- Existing Value and committee gates remain unchanged.

#### `BET365_INDEPENDENT`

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

### LIVE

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

### Combinations

Exactly two eligible records from distinct fixtures are required. Both legs must already be Bet365-verified and committee-approved in Shadow Ledger. Combined odds remain theoretical until manually verified at Bet365. Private review is mandatory.

### Telegram integrity

A reservation is not delivery. Valid delivery requires both `messageId` and `chatId` from the private review destination.

- Pick status and delivery use the same private credential resolver.
- Only complete private bot-token/chat pairs are valid.
- The technical alerts channel cannot count as the private review destination.
- Approval/rejection callbacks must use the bot and private chat that originated the review message.
- Fresh pending Shadow Ledger reviews may be reconciled inside the Cloudflare cycle.

## Current production truth

- `main` at this checkpoint: `8bfdbc9fdab8d0f8fa65ed4a1f6cec89adab1978`.
- Latest functional runtime merge: PR `#698`, v88.
- PR `#699` added AI Headquarters coordination documentation only.
- There are no open PRs at the start of this update.
- Issues `#249` and `#254` still contain historical bodies and are not evidence of the current v88 result.
- The public production endpoints were not readable from the CTO execution network at this checkpoint because the Workers hostname did not resolve. This does not prove a Worker outage.
- No current observer artifact proves PREMATCH or LIVE progression after v88.
- No real `PENDING_HUMAN_REVIEW`, Shadow Ledger eligible record, private Telegram `messageId`/`chatId`, valid two-leg combination or X `postId` has been verified.
- Dry-run and human review remain required.
- Automatic betting and payments remain disabled.

## Nearest blockers

- PREMATCH, Shadow Ledger and Telegram: `CURRENT_V88_PREMATCH_OBSERVER_PAYLOAD_NOT_AVAILABLE`.
- LIVE: `CURRENT_V88_LIVE_OBSERVER_PAYLOAD_NOT_AVAILABLE`.
- Combination: `TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED`.
- X: `REAL_X_POST_ID_NOT_VERIFIED`.

No evidence currently justifies weakening Bet365, freshness, market identity, Value, evidence or committee rules, changing providers, or rotating another campaign merely to generate activity.

## Next verifiable step

Use the first available current source:

1. a current redacted `/api/operations/pick-status` payload;
2. a current redacted `/api/marketing/x/status` payload;
3. a protected observer issue or artifact generated after PR `#698`;
4. the next private Telegram exact-status message;
5. a reconciler result proving both Telegram receipt fields.

For PREMATCH, continue from the first specific blocker in either the normal consensus lane or `BET365_INDEPENDENT`. For LIVE, continue from the first specific gap among acquisition, catalogue, fixture matching, Bet365 payload, current statistics, generated signals, exact quoted market, Bet365 verification, Value, committee, Shadow Ledger and human review. Correct only that blocker.

## X policy

Complete OAuth credentials are required. Automatic content must be truthful, evidence-backed and governed. A pick post requires human approval. Daily caps, spacing, idempotency, attribution and prohibited-claim controls remain active. Readiness is not publication; success requires a provider-returned `postId`.

## Parallel lanes

Maintain verified two-to-three-season evidence coverage. Last-minute intelligence requires source, freshness and contradiction handling. Library content must be licensed/open or lawfully summarized. Training must retain provenance, objectives and assessment evidence. Bible and handoff changes must reflect confirmed code and production truth.

## GitHub rules

Use focused branches and PRs. Serialize shared provider, decision and publication changes. Inspect artifacts before provider changes. Apply the CI infrastructure exception only after complete independent validation, exact-head green Cloudflare Preview, mergeability confirmation and documented evidence. Never use the exception for an actionable test failure. Recheck production after every merge. Never expose secrets or private candidate information. Never activate automatic betting or payments.
