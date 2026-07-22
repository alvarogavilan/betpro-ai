# BetPro AI — Project Continuation Handoff

Updated: 2026-07-22
Repository: `alvarogavilan/betpro-ai`
Branch: `main`
Current confirmed main SHA: `cf928679f60dc1cf6cc59805f5c4b196b8158833`
Current runtime-bearing SHA: `cf928679f60dc1cf6cc59805f5c4b196b8158833`

## Source of truth

GitHub, Cloudflare production, protected workflow artifacts and persisted KV state are authoritative. Chat history is not.

Before every change inspect:

- `main` and all open PRs;
- CI, workflow jobs, logs and artifacts;
- issues `#249`, `#254`, `#435` and `#492`;
- latest production watchers and mirror state;
- `GET /api/operations/pick-status`;
- `GET /api/marketing/x/status`.

Never claim pick delivery without a real private Telegram `messageId` and `chatId`. Never claim X publication or growth without a provider-returned `postId` or independently verified analytics.

## Immutable safety and quality rules

- Bet365 is mandatory.
- Consensus requires Bet365 plus at least two distinct real bookmakers with complete fresh quotes.
- Prematch candidates must begin within 24 hours.
- LIVE candidates require current statistics and fresh exact Bet365 quotes.
- Historical, sporting and market evidence are mandatory.
- Probability, Value, risks, entry price and alternatives remain governed.
- The committee retains real vetoes.
- Shadow Ledger persistence precedes private Telegram review.
- Human review is mandatory before controlled publication.
- Automatic betting and payments remain disabled.
- Never fabricate odds, statistics, sources, receipts, post IDs, followers or performance.

## Primary objective

Generate repeatable professional football candidates, persist every eligible candidate in Shadow Ledger, deliver it to Álvaro's private Telegram for review, record the human decision, publish only to the selected controlled destination and measure CLV and settlement without modifying the original observation.

The lifecycle is incomplete until production confirms real private Telegram `messageId` and `chatId` values and Álvaro sees the review message.

## Seven CEO lanes

1. Picks and Telegram: LIVE, prematch and two-leg combinations.
2. Football data: normally three verified seasons, with two as minimum supported evidence.
3. Marketing and social: truthful, attributable organic growth.
4. Lawful library and employee learning.
5. Verified last-minute intelligence.
6. Living Bible and handoff synchronized with code.
7. Permanent multitasking, with provider and pick work as P0.

## Governed pick lifecycle

Every eligible candidate must pass:

1. complete fixture identity;
2. fresh verified Bet365 quote;
3. two additional distinct fresh real bookmakers;
4. historical, sporting and market evidence;
5. probability, fair price, edge and Value;
6. substantive thesis, invalidations, risks and alternatives;
7. committee approval with no veto;
8. persistence as `SHADOW_PENDING_HUMAN_REVIEW`;
9. private Telegram review request;
10. persistence of real `messageId` and `chatId`.

No automatic approval, public pick publication, betting or payment execution is allowed.

## Current runtime architecture

### Prematch

- The Odds API is the configured prematch provider.
- API-Football is disabled only inside the prematch provider orchestrator and remains reserved for LIVE, statistics and directed history.
- Provider freshness is 900 seconds.
- Governed prematch cadence is 30 minutes during Madrid daytime, 15 minutes in peak periods and 120 minutes overnight.
- Eligible picks are deduplicated and handed sequentially to Shadow Ledger and private review.

### LIVE

- The governed LIVE radar runs on each safe 15-minute trigger.
- Historical profiles require at least two verified seasons for both teams.
- Exact lines require Bet365, two additional fresh bookmakers, defendable probability and positive Value.
- Missing statistics, history, consensus, evidence, risks or committee approval fails closed.

### Combinations

- Exactly two eligible records from distinct fixtures are required.
- Both legs must already be Bet365-verified and committee-approved in Shadow Ledger.
- Combined odds remain a theoretical multiplication until manually verified at Bet365.
- Private human review is mandatory.

### Telegram receipt integrity

- A reservation without a receipt is a recoverable lease, not a delivery.
- A valid receipt requires both `messageId` and `chatId`.
- Credential selection uses complete token/chat pairs only.
- Recoverable Telegram transport failures may try the next complete configured pair.
- Fresh pending reviews in Shadow Ledger can be reconciled inside the Cloudflare cycle.

## Bounded governed scan campaign

PR `#571` introduced bounded production retries:

- version `2026-07-22-bounded-retry-v5`;
- maximum three attempts;
- failed provider calls, no candidate and candidate-without-receipt do not consume success;
- the campaign closes early only with a verified private receipt;
- after the maximum attempts it fails closed as exhausted;
- public state exposes only bounded redacted attempt metadata.

PR `#572` rotated the private operational diagnostic to:

- schema `betpro-pick-lanes-status-v5`;
- Telegram deduplication key `scheduler:pick-lanes:telegram-status:v4`.

This forces one fresh private diagnostic while preserving later idempotency. It does not prove a pick was delivered.

## Production configuration confirmed in GitHub

`wrangler.toml` currently confirms:

- `BETPRO_FEED_PROVIDER="the-odds-api"`;
- dry-run enabled;
- private review automation enabled;
- LIVE and combination review lanes enabled;
- bounded force version v5 with three attempts;
- normal `*/15` Cloudflare cron only;
- automatic betting and payments are not enabled.

## Current verified production truth

At this checkpoint:

- `main` is `cf928679f60dc1cf6cc59805f5c4b196b8158833`;
- there are no open PRs;
- issue `#249` still exposes watcher run `29785079431`, older than the current runtime;
- issue `#254` still exposes watcher run `29779888317`, with zero LIVE fixtures and `API_FOOTBALL_RATE_LIMITED`;
- issue `#435` remains an historical false positive with null Telegram IDs and is not delivery proof;
- issue `#492` contains no real X `postId` or verified follower analytics;
- CI run `29911722974` created job `88895982446` with `steps=null`, no logs and no artifacts;
- direct requests to both Workers endpoints failed in the CTO execution network because the hostname could not be resolved;
- no current accessible evidence proves a new candidate reached `PENDING_HUMAN_REVIEW`, a new Shadow Ledger record was written, Telegram returned both receipt IDs, a combination was delivered or X returned a `postId`.

The endpoint access failure is not proof of a Cloudflare runtime failure.

## Nearest confirmed blocker

`CURRENT_V5_PRODUCTION_RESULT_NOT_INDEPENDENTLY_READABLE`

The bounded retry implementation and fresh Telegram diagnostic exist in `main`, but their production result cannot currently be independently verified through the public endpoint, protected watcher or artifact channel.

No safe provider, Bet365, evidence, probability, Value, committee or Telegram logic change is justified until current production state is readable.

## Next verifiable step

Use the first available source below, in order:

1. a successful response from `/api/operations/pick-status` showing `forceScan`, `pickLanes` and receipt-presence booleans;
2. the private Telegram message `PICK ENTREGADO` or `ESTADO EXACTO DE PICKS · betpro-pick-lanes-status-v5`;
3. a successful production mirror or protected watcher artifact newer than `cf928679`;
4. an updated issue `#435` reconciler result produced after the v5 runtime.

Then:

- if both receipt-presence booleans are true, verify the private message before declaring success;
- otherwise correct only the first current `pickLanes.*.nearestBlocker`;
- do not relax Bet365, consensus, evidence, probability, Value or committee gates;
- do not rotate another force version merely because the current result is unreadable.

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
