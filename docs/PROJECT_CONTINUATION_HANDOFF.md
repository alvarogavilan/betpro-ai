# BetPro AI — Project Continuation Handoff

Updated: 2026-07-23
Repository: `alvarogavilan/betpro-ai`
Branch: `main`

The exact `main` tip must always be read from GitHub immediately before work. Do not embed it here because every handoff merge changes that SHA.

## Source of truth

GitHub, Cloudflare production, protected workflow evidence, persisted KV state and real Telegram/X receipts are authoritative. Chat history is not.

Before any change inspect `main`, all open PRs, CI jobs/logs/artifacts, workflows, issues `#249`, `#254`, `#435` and `#492`, the latest production watchers, `GET /api/operations/pick-status` and `GET /api/marketing/x/status`.

Never claim pick delivery without a real private Telegram `messageId` and `chatId`. Never claim X publication or growth without a provider-returned `postId` or independently verified analytics.

## Immutable safety and quality rules

- Bet365 is mandatory.
- Consensus requires Bet365 plus at least two distinct real bookmakers with complete fresh quotes.
- Prematch candidates must begin within 24 hours.
- LIVE candidates require current statistics and fresh exact Bet365 quotes.
- Market, selection, line and period must match across all three bookmakers.
- Historical, sporting and market evidence are mandatory.
- Probability, fair price, Value, risks, entry price and alternatives remain governed.
- The committee retains real vetoes.
- Shadow Ledger persistence precedes private Telegram review.
- Human review remains mandatory.
- Automatic betting and payments remain disabled.
- Never fabricate odds, statistics, evidence, receipts, post IDs, followers or performance.

## Seven CEO lanes

1. Picks and Telegram: LIVE, prematch and two-leg combinations.
2. Football data: normally three verified seasons, with two as the minimum supported evidence.
3. Marketing and social: truthful, attributable organic growth.
4. Lawful library and employee learning.
5. Verified last-minute intelligence.
6. Living Bible and handoff synchronized with code.
7. Permanent multitasking, with provider and pick work as P0.

## Governed pick lifecycle

Every eligible candidate must pass complete fixture identity, fresh Bet365, two additional fresh real bookmakers, historical/sporting/market evidence, probability and Value, thesis/risks/alternatives, committee approval without veto, `SHADOW_PENDING_HUMAN_REVIEW`, private Telegram review and persistence of real `messageId` and `chatId`.

No automatic approval, public pick publication, betting or payment execution is allowed.

## Current runtime architecture

### Prematch

- The Odds API is the configured acquisition provider.
- API-Football is reserved for LIVE, statistics and directed historical/sporting evidence.
- Freshness is 900 seconds.
- The Odds API requests the governed peer-bookmaker basket and can run one bounded recovery request when the first response does not provide Bet365 plus two complete peers.
- Market consensus remains fail-closed and requires three complete fresh bookmakers.
- API-Football evidence requests use shared backpressure, provider rate headers and bounded retry handling before committee review.

### LIVE

- Acquires up to 20 fixtures from one `/fixtures?live=all` response.
- Prioritizes useful first-half and second-half windows.
- Queries Bet365 for at most 8 targets.
- Performs statistics recovery for at most 2 Bet365-matched fixtures.
- Stops after the first provider rate-limit response.
- Allows at most 8 private review handoffs per cycle.
- Requires exact market, selection, line and period across Bet365 and both peer bookmakers.
- Supports governed next-goal, team-to-score, totals, BTTS, corners, cards, shots, Asian handicap and first-half goal families.
- Keeps minimum edge 3%, expected Value 5%, at least three current signals, verified two-season minimum evidence, complete sporting/market evidence and committee approval without veto.

### Combinations

Exactly two eligible records from distinct fixtures are required. Both legs must already be Bet365-verified and committee-approved in Shadow Ledger. Combined odds remain theoretical until manually verified at Bet365. Private human review is mandatory.

### Telegram receipt integrity

- A reservation without a receipt is a recoverable lease, not a delivery.
- A valid receipt requires both `messageId` and `chatId`.
- Credential selection uses complete token/chat pairs only.
- Recoverable Telegram failures may try the next complete configured pair.
- Fresh pending reviews in Shadow Ledger can be reconciled inside the Cloudflare cycle.

## Current production configuration

`wrangler.toml` currently preserves:

- The Odds API as prematch provider;
- dry-run enabled;
- private review automation enabled;
- LIVE and combination lanes enabled;
- LIVE scan limit 20;
- Bet365 LIVE query limit 8;
- normal `*/15` Cloudflare cron;
- automatic betting and payments disabled;
- governed force campaign `2026-07-23-provider-ineligible-force-deferral-v17`;
- maximum three real provider attempts.

PR `#601` changed the force-attempt accounting so a cycle with `ALL_PROVIDERS_FAILED`, no provider attempt and a demonstrated quota/cooldown condition is deferred rather than consumed. It exposes only normalized outcome and deferral count. It does not relax any pick gate.

## Current verified repository and validation truth

- `main` tip at this checkpoint is `96069d4978b34b75304c8df5557c34feca2246fe`, merge of PR `#601`; always re-read it before future work.
- No PR was open when this handoff update began.
- PR `#601` exact-head Cloudflare Preview was green, build `a76f38a3-2ebd-4663-8874-e6f38a1f0b39`.
- Independent focused validation for #601 passed 5/5.
- GitHub Actions run `29968609222`, job `89085402334`, failed before starting steps with `steps=null` and no logs.
- That run produced no artifacts.
- Issues `#249` and `#254` still contain historical watcher bodies and must not be interpreted as v17 production evidence.
- Issue `#435` remains historical unless a new reconciler result proves both Telegram receipts.
- Issue `#492` contains no verified X `postId`.
- The production endpoints were not independently readable from the CTO execution network during this checkpoint; that does not prove a Worker failure.

## Latest observed production progression

Production evidence received through the private operational diagnostic established:

1. the old `lock_active` scheduler defect was fixed;
2. a subsequent real The Odds API cycle reached one event and three market rows;
3. prematch then stopped at committee/evidence and insufficient-bookmaker stages;
4. peer-bookmaker coverage and bounded consensus recovery were added through v16;
5. the first post-v16 cycle returned `ALL_PROVIDERS_FAILED` before a provider started while LIVE still analysed fixtures;
6. v17 now preserves the three governed attempts until an external provider actually starts.

No current evidence proves a pick reached `PENDING_HUMAN_REVIEW`, created a new eligible combination or produced both private Telegram receipts.

## Nearest confirmed blocker

`V17_REAL_PROVIDER_ATTEMPT_AND_RESULT_PENDING_VERIFICATION`

This is not evidence that Bet365, probability, Value, committee, Shadow Ledger or Telegram needs another change. Do not rotate another campaign or alter filters until the first v17 cycle that actually starts a provider is observed.

## Next verifiable step

Use the first available source below:

1. a successful `/api/operations/pick-status` response showing v17 `forceScan`, provider attempt/defer state, current `pickLanes` and receipt-presence booleans;
2. the next private Telegram `ESTADO EXACTO DE PICKS` message produced after `96069d49`;
3. a protected watcher/mirror artifact newer than `96069d49`;
4. a reconciler result proving both private Telegram receipts.

Then correct only the first current blocker:

- if no provider started because quota/cooldown remains active, preserve the pending campaign and do not consume another version;
- if a provider started, inspect the exact acquisition/consensus/evidence/committee blocker;
- if a candidate passed, require Shadow Ledger and both Telegram receipt-presence flags before declaring success.

## X policy

- Complete OAuth credentials are required.
- Automatic content must be truthful, evidence-backed and governed.
- `PICK` remains excluded from automatic policy and requires human approval.
- Daily caps, spacing, idempotency, attribution and prohibited-claim controls remain active.
- Readiness is not publication; success requires a provider-returned `postId`.

## Parallel professional lanes

- Maintain verified two-to-three-season evidence coverage.
- Last-minute intelligence requires source, freshness and contradiction handling.
- Library content must be licensed/open or lawfully summarized.
- Training must retain provenance, objectives and assessment evidence.
- Bible and handoff changes must reflect confirmed code and production truth.

## GitHub working rules

- Use focused branches and PRs.
- Serialize changes to shared provider, decision and publication files.
- Inspect current artifacts before changing provider logic.
- Apply the CI infrastructure exception only after complete independent validation, exact-head green Cloudflare Preview, mergeability confirmation and documented evidence.
- Never use the exception for an actionable test failure.
- Recheck production after every merge.
- Never expose secrets, Telegram receipt values or private candidate information publicly.
- Never activate automatic betting or payments.
