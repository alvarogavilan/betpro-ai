# BetPro AI — Project Continuation Handoff

Updated: 2026-07-22
Repository: `alvarogavilan/betpro-ai`
Branch: `main`
Current confirmed main SHA: `16fab700b26d78558ed2f300c534003d7e77c001`
Current runtime-bearing SHA: `8ba9326b80ed18160393aaefb9f48eac366d04b9`
Current deployment/campaign SHA: `16fab700b26d78558ed2f300c534003d7e77c001`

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
- Probability, fair price, Value, risks, entry price and alternatives remain governed.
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

PR `#574` bounded API-Football pressure inside each governed LIVE cycle:

- one `/fixtures?live=all` acquisition per cycle;
- statistics recovery limited to two Bet365-matched fixtures;
- one statistics request per fixture;
- immediate stop after the first rate-limit response;
- provider limits defer work to the next 15-minute cron rather than retrying the full scan inside one Worker.

PR `#575` synchronized the executable tests with that bounded request contract.

PR `#576` made the existing LIVE market catalogue eligible for governed Value review using conservative observed-and-contracted probabilities:

- `next_goal`;
- `team_to_score`;
- `total_goals_live`;
- `btts_live`;
- `corners_live`;
- `cards_live`;
- `shots_live`;
- `asian_handicap_live`.

The model uses current minute, score and observable statistics; Poisson with football-informed contraction is used for goals, corners, cards and shots, while bounded pressure signals are used for next-goal, team-to-score, BTTS and handicap families. Missing minute, score or required statistics fails closed. Existing upstream probabilities remain preferred when present.

The LIVE gates remain unchanged:

- exact fresh Bet365 line;
- two additional distinct fresh real bookmakers;
- at least three current signals;
- minimum edge 3%;
- minimum expected Value 5%;
- verified two-season minimum historical evidence for both teams;
- complete sporting and market evidence;
- committee approval with no veto;
- Shadow Ledger before Telegram.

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

## Current governed scan campaign

PR `#577` rotated production to:

- version `2026-07-22-live-market-probability-v6`;
- maximum three attempts;
- normal `*/15` Cloudflare cron only;
- dry-run and mandatory private human review;
- early completion only after a verified private Telegram receipt.

The campaign exists only to exercise the runtime from PR `#576`; it does not relax Bet365, consensus, evidence, probability, Value, committee, Shadow Ledger or Telegram requirements.

## Production configuration confirmed in GitHub

`wrangler.toml` currently confirms:

- `BETPRO_FEED_PROVIDER="the-odds-api"`;
- dry-run enabled;
- private review automation enabled;
- LIVE and combination review lanes enabled;
- force version `2026-07-22-live-market-probability-v6`;
- maximum three attempts;
- normal `*/15` Cloudflare cron only;
- automatic betting and payments are not enabled.

## Current verified production truth

At this checkpoint:

- `main` is `16fab700b26d78558ed2f300c534003d7e77c001`;
- there are no open PRs;
- issue `#249` still exposes watcher run `29785079431`, older than the current runtime;
- issue `#254` still exposes watcher run `29779888317`, mode v4, zero LIVE fixtures and `API_FOOTBALL_RATE_LIMITED`, therefore it is not current v6 evidence;
- issue `#435` remains an historical false positive with null Telegram IDs and is not delivery proof;
- issue `#492` contains no real X `postId` or verified follower analytics;
- PR `#577` CI run `29916382879` created job `88911110808` with `steps=null`, no logs and no artifacts;
- PR `#577` exact-head Cloudflare Preview was green, build `589ccca3-58db-499e-aa9b-c8ca4bc028db`;
- direct requests to both Workers endpoints still fail in the CTO execution network because the hostname cannot be resolved;
- no accessible evidence proves the v6 campaign produced a candidate, a new `PENDING_HUMAN_REVIEW`, a new Shadow Ledger record, both Telegram receipt IDs, a delivered combination or an X `postId`.

The endpoint access failure is not proof of a Cloudflare runtime failure.

## Nearest confirmed blocker

`CURRENT_V6_PRODUCTION_RESULT_NOT_INDEPENDENTLY_READABLE`

The bounded LIVE request repair, eight-market probability coverage and v6 production campaign are present in `main`, but their current production result cannot be independently read through the public endpoint, protected watcher or artifact channel.

No additional provider, Bet365, evidence, probability, Value, committee, Shadow Ledger or Telegram change is safe until current v6 production state is readable.

## Next verifiable step

Use the first available source below, in order:

1. a successful response from `/api/operations/pick-status` showing `forceScan`, `pickLanes` and receipt-presence booleans for version v6;
2. the private Telegram message `PICK ENTREGADO` or `ESTADO EXACTO DE PICKS · betpro-pick-lanes-status-v5` produced after runtime `8ba9326b` and campaign `16fab700`;
3. a successful production mirror or protected watcher artifact newer than `16fab700`;
4. an updated issue `#435` reconciler result produced after the v6 runtime.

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
