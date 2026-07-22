# BetPro AI — Project Continuation Handoff

Updated: 2026-07-22
Repository: `alvarogavilan/betpro-ai`
Branch: `main`
Current runtime checkpoint SHA: `8833ae6df6f35c6f97816480a7a1ce5250dcff5f`
Current runtime-bearing SHA: `e48b1c2e209f51cc4cc17746d2852286325a9095`
Current diagnostic SHA: `8833ae6df6f35c6f97816480a7a1ce5250dcff5f`

The exact `main` tip must always be read from GitHub immediately before work. It is intentionally not embedded here because merging a handoff PR changes that SHA and would make the document stale at the moment of merge.

## Source of truth

GitHub, Cloudflare production, protected workflow artifacts and persisted KV state are authoritative. Chat history is not.

Before every change inspect `main`, all open PRs, CI jobs/logs/artifacts, workflows, issues `#249`, `#254`, `#435` and `#492`, the latest production watchers, `GET /api/operations/pick-status` and `GET /api/marketing/x/status`.

Never claim pick delivery without a real private Telegram `messageId` and `chatId`. Never claim X publication or growth without a provider-returned `postId` or independently verified analytics.

## Immutable safety and quality rules

- Bet365 is mandatory.
- Consensus requires Bet365 plus at least two distinct real bookmakers with complete fresh quotes.
- Prematch candidates must begin within 24 hours.
- LIVE candidates require current statistics and fresh exact Bet365 quotes.
- Market, selection, line and period must match across the three bookmakers.
- Historical, sporting and market evidence are mandatory.
- Probability, fair price, Value, risks, entry price and alternatives remain governed.
- The committee retains real vetoes.
- Shadow Ledger persistence precedes private Telegram review.
- Human review is mandatory before controlled publication.
- Automatic betting and payments remain disabled.
- Never fabricate odds, statistics, sources, receipts, post IDs, followers or performance.

## Seven CEO lanes

1. Picks and Telegram: LIVE, prematch and two-leg combinations.
2. Football data: normally three verified seasons, with two as minimum supported evidence.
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

- The Odds API is the configured provider.
- API-Football is disabled only inside prematch orchestration and remains reserved for LIVE, statistics and directed history.
- Freshness is 900 seconds.
- Governed cadence is 30 minutes during Madrid daytime, 15 minutes in peak periods and 120 minutes overnight.

### LIVE

Current runtime includes the bounded request architecture from PRs `#574-#576`, exact period-aware consensus from PR `#584`, campaign v9 from PR `#585`, and widened fixture coverage from PR `#586`.

The v10 runtime:

- acquires up to 20 fixtures from one `/fixtures?live=all` response;
- prioritizes useful first-half and second-half windows;
- queries Bet365 for at most 8 targets;
- performs statistics recovery for at most 2 Bet365-matched fixtures;
- stops after the first provider rate-limit response;
- allows at most 8 private review handoffs per cycle;
- requires exact market, selection, line and period across Bet365 and both peer bookmakers;
- supports governed LIVE families for next goal, team to score, totals, BTTS, corners, cards, shots, Asian handicap and first-half goals;
- keeps minimum edge 3%, expected Value 5%, at least three current signals, verified two-season minimum evidence, complete sporting/market evidence and committee approval without veto.

### Combinations

Exactly two eligible records from distinct fixtures are required. Both legs must already be Bet365-verified and committee-approved in Shadow Ledger. Combined odds remain theoretical until manually verified at Bet365. Private human review is mandatory.

### Telegram receipt integrity

- A reservation without a receipt is a recoverable lease, not a delivery.
- A valid receipt requires both `messageId` and `chatId`.
- Credential selection uses complete token/chat pairs only.
- Recoverable Telegram failures may try the next complete configured pair.
- Fresh pending reviews in Shadow Ledger can be reconciled inside the Cloudflare cycle.

## Current production configuration

`wrangler.toml` confirms:

- `BETPRO_FEED_PROVIDER="the-odds-api"`;
- dry-run enabled;
- private review automation enabled;
- LIVE and combination lanes enabled;
- `BETPRO_LIVE_SCAN_LIMIT="20"`;
- `BETPRO_LIVE_BET365_QUERY_LIMIT="8"`;
- force campaign `2026-07-22-live-coverage-budget-v10`;
- maximum three attempts;
- normal `*/15` Cloudflare cron only;
- automatic betting and payments not enabled.

PR `#587` rotated the redacted private operational diagnostic to `betpro-pick-lanes-status-v6` and Telegram deduplication key v5. It does not expose candidate details, odds, `messageId` or `chatId`.

## Current verified production truth

- GitHub `main` includes PR `#588`; its exact tip must be queried live rather than copied into this file.
- The current runtime checkpoint remains `8833ae6df6f35c6f97816480a7a1ce5250dcff5f` and the runtime-bearing SHA remains `e48b1c2e209f51cc4cc17746d2852286325a9095`.
- There are no open PRs at this checkpoint.
- PR `#586` exact-head Cloudflare Preview was green, build `32237d84-ca92-4e20-a8d0-c960671f8b50`; independent validation passed 5/5; CI run `29922684333`, job `88931843803`, ended before steps with no logs.
- PR `#587` exact-head Cloudflare Preview was green, build `06b93e9d-e80b-446c-adcd-2fb570198466`; CI run `29923762424`, job `88935531542`, ended before steps with no logs.
- PR `#588` exact-head Cloudflare Preview was green, build `2f905ae1-21ab-4a0c-bc10-baba5dcc2c30`; CI run `29930263645`, job `88957822910`, ended before steps with no logs or artifacts.
- Issue `#249` still exposes watcher run `29785079431`, older than v10.
- Issue `#254` still exposes watcher run `29779888317`, mode v4 and an old `API_FOOTBALL_RATE_LIMITED` result; it is not v10 evidence.
- Issue `#435` remains a historical false positive with null Telegram IDs and is not delivery proof.
- Issue `#492` contains no real X `postId` or verified follower analytics.
- Direct DNS resolution of the production hostname and two exact public endpoints failed from the CTO execution environment; the same failure affected known Cloudflare Preview hostnames in that suffix.
- No accessible evidence proves v10 produced a candidate, a new `PENDING_HUMAN_REVIEW`, a new Shadow Ledger record, both Telegram receipt IDs, a delivered combination or an X `postId`.

The endpoint access failure is not proof of a Cloudflare runtime failure.

## Nearest confirmed blocker

`CURRENT_V10_STATUS_V6_NOT_INDEPENDENTLY_READABLE`

No further provider, Bet365, evidence, probability, Value, committee, Shadow Ledger or Telegram change is safe until the current v10 result is readable.

## Next verifiable step

Use the first available source below:

1. a successful response from `/api/operations/pick-status` showing `forceScan`, `pickLanes`, diagnostic v6 and receipt-presence booleans;
2. the private Telegram message `PICK ENTREGADO` or `ESTADO EXACTO DE PICKS · betpro-pick-lanes-status-v6` produced after runtime checkpoint `8833ae6d`;
3. a successful production mirror or protected watcher artifact newer than runtime checkpoint `8833ae6d`;
4. an updated issue `#435` reconciler result produced after v10.

If both receipt-presence booleans are true, verify the private message before declaring success. Otherwise correct only the first current `pickLanes.*.nearestBlocker`. Do not relax Bet365, consensus, evidence, probability, Value or committee gates. Do not rotate another force version merely because the current result is unreadable.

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
