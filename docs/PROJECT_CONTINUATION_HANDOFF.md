# BetPro AI — Project Continuation Handoff

Updated: 2026-07-22
Repository: `alvarogavilan/betpro-ai`
Branch: `main`
Current confirmed main SHA: `257bd6f6b0ce9708c37c1a33b9d4da1ead857026`
Current runtime-bearing SHA: `257bd6f6b0ce9708c37c1a33b9d4da1ead857026`

## Source of truth

GitHub, Cloudflare production, protected workflow artifacts and persisted KV status are authoritative. Chat history is not. Before every change inspect `main`, open PRs, CI, workflows, issues `#249`, `#254`, `#435` and `#492`, current artifacts and both public read-only endpoints:

- `GET /api/operations/pick-status`
- `GET /api/marketing/x/status`

Never claim a pick delivery without a real private Telegram `messageId` and `chatId`. Never claim X publication or growth without a provider-returned `postId` or independently verified analytics.

## Immutable rules

- Bet365 is mandatory.
- Consensus requires Bet365 plus at least two distinct real bookmakers with complete fresh quotes.
- Prematch candidates must begin within 24 hours.
- LIVE candidates require current statistics and fresh exact Bet365 quotes.
- Historical, sporting and market evidence are mandatory.
- Probability, Value, risks, entry price and alternatives remain governed.
- The committee retains real vetoes.
- Shadow Ledger persistence precedes Telegram review.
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

PRs `#450` and `#453` implement review and destination controls. PRs `#515–#518` connect the Cloudflare cron to Shadow Ledger, private Telegram review, current redacted status and immutable receipt-presence proof.

- Every eligible candidate goes first to Álvaro's private Telegram.
- Private delivery is not public approval.
- Rejection never publishes.
- Approval records reviewer, source, time and destinations.
- LIVE approvals go to Premium and at most two per Madrid day to Gratis.
- Prematch and combinations allow Gratis, Premium, both or reject.
- Telegram receipt values remain private; public status exposes only presence booleans.

PR `#526` forwards every eligible prematch candidate instead of discarding all but `bestPick`. PR `#528` connects LIVE and two-leg combinations. PR `#532` labels combined odds as a theoretical product, not a final Bet365 combination quote. PR `#534` recognizes real combination receipts. PR `#543` routes review messages to the dedicated private review chat before technical fallbacks.

### Receipt integrity and Telegram transport

PR `#556` closes the defect where a reserved notification fingerprint could be reported as delivered even when `messageId` and `chatId` were null.

- A reservation without a receipt is a three-minute recoverable lease, not a delivery.
- Concurrent attempts return `REVIEW_NOTIFICATION_IN_PROGRESS`.
- Expired and inherited reservations without receipts are retried.
- A receipt is confirmed in KV only when both `messageId` and `chatId` exist.
- A duplicate without a receipt fails closed with `PRIVATE_REVIEW_RECEIPT_REQUIRED`.
- A duplicate with a confirmed receipt reconciles the receipt into Shadow Ledger.
- A Shadow Ledger record with `reviewRequested=true` but missing IDs retries Telegram.
- `reviewRequested=true` is valid only with both IDs.

PR `#560` prevents token/chat cross-family mixing. The resolver now accepts only complete ordered credential pairs, prioritizes complete private-review pairs and uses the complete alert pair only as an intact final fallback. Missing complete credentials fail closed.

Issue `#435` contains an old false positive (`delivered=true`, `duplicate=true`, IDs null). It is not proof of delivery and must not be reused if the event has started.

## Current runtime architecture through PR #561

### Prematch

- PR `#559` routes prematch through The Odds API and disables API-Football only in the prematch provider orchestrator.
- API-Football remains reserved for governed LIVE fixtures, statistics and directed history.
- The legacy cron is disabled.
- Provider freshness is aligned to 900 seconds.
- PR `#561` scans governed prematch every 30 minutes during Madrid daytime, every 15 minutes in peak hours and every 120 minutes overnight.
- The cadence is bounded to 47 theoretical daily windows, below the internal budget of 50.
- Eligible picks are deduplicated and handed sequentially to Shadow Ledger and private review.

### LIVE

- The governed radar runs on every safe 15-minute trigger, independently of prematch adaptive cadence.
- Fixture, competition and team IDs are preserved for evidence joins.
- Historical profiles require at least two verified seasons for both teams.
- Exact lines require Bet365, two additional distinct fresh bookmakers, defendable probability and positive Value.
- Up to five ranked eligible lines are checked against one multi-bookmaker payload.
- Missing statistics, history, consensus, evidence, risks or committee approval fails closed.
- Missing verified history may be completed on demand without bypassing provenance or committee gates.

### Combinations

- Exactly two eligible records from distinct fixtures are required.
- Both legs must already be Bet365-verified and committee-approved in Shadow Ledger.
- The combined price remains a theoretical multiplication until manually verified at Bet365.
- Private human review is mandatory.

### Production observability

- PR `#548` adds the read-only production mirror.
- PR `#549` writes bounded redacted mirror blocks into issues `#249`, `#254` and `#492`.
- PR `#552` triggers mirrors after critical runtime changes.
- PR `#554` exposes persisted redacted `pickLanes` through `/api/operations/pick-status`.
- PR `#558` rotates the private lane-status diagnostic to schema `betpro-pick-lanes-status-v4`, forcing one current diagnostic while preserving later idempotency.
- `pickLanes` contains only aggregate counts, receipt-presence booleans, provider errors and `nearestBlocker` values.
- Public status must never expose candidate identity, teams, selections, odds, Shadow Ledger IDs, Telegram IDs or secrets.

## Professional report standard

Private review reports use grounded fields only: event, competition, kickoff or LIVE minute, market, selection, Bet365 price, probabilities, edge, expected Value, fair price, minimum entry, bookmaker depth, historical/sporting/market/live evidence, verified late news, thesis, invalidations, risks, alternatives and committee votes.

Never invent missing metrics.

## Current production truth

The readable watcher bodies remain older than the current runtime:

- `#249` still exposes run `29785079431`.
- `#254` still exposes run `29779888317` with zero LIVE fixtures and `API_FOOTBALL_RATE_LIMITED`.
- `#435` exposes an old false-positive duplicate with null Telegram IDs; PRs `#556` and `#560` corrected receipt integrity and credential pairing.
- `#492` contains no real X `postId` or verified follower analytics.

Both public Workers endpoints were requested after current runtime changes, but the CTO execution network could not obtain a valid application response. That access failure is not proof of a runtime blocker.

### Nearest confirmed blocker

`POST_560_PRIVATE_RECEIPT_OR_CURRENT_LANE_STATUS_NOT_YET_VERIFIED`

The known receipt and credential-pairing defects are closed. The next production cycle must either:

- deliver a valid eligible candidate and persist both Telegram receipt IDs; or
- expose the current fail-closed blocker through `pickLanes.*.nearestBlocker` or the private `betpro-pick-lanes-status-v4` diagnostic.

No current evidence proves a new candidate reached `PENDING_HUMAN_REVIEW`, a new Shadow Ledger record was written, a private review produced real IDs, a combination was delivered, or X returned a `postId`.

## X policy

- Complete OAuth 1.0a credentials are required.
- Automatic content is limited to truthful evidence-backed authority content.
- `PICK` remains excluded from automatic policy and requires human approval.
- Daily caps, spacing, idempotency, attribution and prohibited-claim controls remain active.
- Readiness is not publication; success requires a provider-returned `postId`.

## GitHub Actions incident

PRs `#558–#561` again produced jobs with `steps=null` and no executable logs. Their exact-head Cloudflare Preview builds were green, each PR was mergeable, each diff was narrowly scoped and the documented independent validation was completed before merge.

Use the infrastructure exception only when independent validation passes, exact-head Preview is green, the PR is mergeable, evidence is documented and production is rechecked. Never use it for actionable test failures.

## Data, intelligence, library and Bible

- Maintain the two-to-three-season evidence contract and truthful coverage tracking.
- Last-minute claims require source, freshness and contradiction handling.
- Library content must be licensed/open or summarized lawfully.
- Training must retain provenance, objectives and assessment evidence.
- Bible and handoff changes must reflect confirmed code and production truth.

## Immediate next work

1. Read `/api/operations/pick-status`, the private `betpro-pick-lanes-status-v4` message, a successful production mirror, or issue `#435` after a post-`#560` reconciler run.
2. Confirm the served runtime is at least `257bd6f6b0ce9708c37c1a33b9d4da1ead857026`.
3. Require both Telegram IDs before recognizing delivery.
4. If no receipt exists, read all `pickLanes.*.nearestBlocker` values and correct only the first current blocker.
5. Do not change Bet365, consensus, evidence, probability, Value or committee rules speculatively.
6. Confirm combinations only after two eligible distinct-fixture records exist.
7. For X, require complete OAuth and a real `postId`.
8. Continue non-conflicting data, last-minute intelligence, lawful library, training and Bible work without consuming protected provider quota.
9. Update this handoff and the relevant operational issue after every material confirmed change.

## GitHub working rules

- Use focused branches and PRs.
- Serialize changes to shared provider, decision and publication files.
- Inspect artifacts before changing provider logic.
- Prefer partial safe progress over speculative refactors.
- Never expose secrets, Telegram receipt values or private candidate information publicly.
- Never activate automatic betting or payments.
