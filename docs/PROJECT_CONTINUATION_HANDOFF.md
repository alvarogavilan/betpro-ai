# BetPro AI — Project Continuation Handoff

Updated: 2026-07-22
Repository: `alvarogavilan/betpro-ai`
Branch: `main`
Current confirmed main SHA: `fa1b4dbff1e025e596da66006ae84ddd0aa08e93`
Current runtime-bearing SHA: `fa1b4dbff1e025e596da66006ae84ddd0aa08e93`

## Source of truth

GitHub, Cloudflare production, protected workflow artifacts and persisted KV status are the only sources of truth. Chat history is not authoritative. Before every change, inspect `main`, open PRs, CI, workflows, issues `#249`, `#254` and `#492`, current artifacts and both public read-only status endpoints:

- `GET /api/operations/pick-status`
- `GET /api/marketing/x/status`

Never claim pick delivery without a real private Telegram `messageId` and `chatId`. Never claim X publication or follower growth without a real provider `postId` or independently verified analytics.

## Immutable rules

- Bet365 is mandatory.
- Market consensus requires Bet365 plus at least two distinct real bookmakers with complete fresh quotes.
- Prematch candidates must begin within 24 hours.
- LIVE candidates require current live statistics and fresh exact Bet365 quotes.
- Historical, sporting and market evidence are mandatory.
- Probability, Value, risks, entry price and alternative markets remain governed.
- The committee retains real vetoes.
- Human review is mandatory before public pick publication.
- Shadow Ledger persistence precedes Telegram review and performance claims.
- No fabricated odds, statistics, news, sources, post IDs, receipts, followers or track record.
- Automatic betting and payments remain disabled.

## Primary objective

Generate repeatable professional football candidates, persist every eligible candidate in Shadow Ledger, deliver it to Álvaro's private Telegram for review, record the human decision, publish only to the chosen controlled destination and measure CLV and settlement without modifying the original observation.

The lifecycle is not operationally complete until production confirms a current private Telegram `messageId` and `chatId` and Álvaro actually receives the review message.

## Seven CEO lanes

1. **Picks and Telegram:** LIVE, prematch and combinations; private review; controlled Gratis/Premium/both fanout.
2. **Football data:** normally three verified seasons, with two as the minimum supported evidence window.
3. **Marketing and social:** truthful, attributable organic growth; no unapproved automatic pick publication.
4. **Lawful library and employee learning:** licensed/open sources, summaries, curricula and assessments.
5. **Last-minute intelligence:** verified injuries, suspensions, lineups, travel, weather, tactical context and contradiction handling.
6. **Living Bible and handoff:** architecture, decisions, rules, risks, blockers and completion gaps synchronized with code.
7. **Permanent multitasking:** all lanes continue, but provider and pick work always has priority.

## Governed pick lifecycle

PRs `#450` and `#453` implement governed review and destination controls. PRs `#515–#518` connect the Cloudflare cron to Shadow Ledger, private Telegram review, current redacted status and immutable receipt-presence proof.

- Every truly eligible candidate goes first to Álvaro's private Telegram.
- Private delivery is not public approval.
- Rejection never publishes.
- Approval records reviewer, source, time and destinations.
- Publication is idempotent per candidate and destination.
- LIVE approvals go to Premium and at most two per Madrid day to Gratis.
- Prematch and combinations allow Gratis, Premium, both or reject.
- Telegram receipt values remain private; public status exposes only receipt-presence booleans.

PR `#526` forwards every eligible prematch candidate instead of discarding all but `bestPick`. The batch is deduplicated, sequential and bounded.

PR `#528` connects LIVE and two-leg combinations to the same governed cron. PR `#532` labels combined odds truthfully as a theoretical product of individually verified leg prices, not a final Bet365 combination quote. PR `#534` recognizes real combination Telegram receipts without exposing identifiers.

PR `#543` routes review messages to the dedicated private review chat before technical Alert fallbacks. PR `#544` rotates operational telemetry per version while preserving same-version idempotency.

## Current runtime architecture through PR #554

### Prematch

- The Odds API is the primary fresh market-discovery lane.
- API-Football is not used as a prematch fallback and is reserved for governed LIVE fixtures/statistics.
- The legacy cron is disabled so it cannot compete with governed scans.
- Every eligible prematch pick is deduplicated and handed sequentially to Shadow Ledger and private review.

### LIVE

- The governed LIVE radar runs on every safe 15-minute trigger, including prematch adaptive-cadence skips.
- Fixture, competition and team IDs are preserved for evidence joins (`#540`).
- Historical profiles use real `football-library-v1` fixtures and require at least two verified seasons for both teams (`#541`).
- The configured consensus requests Bet365 first and governed peers including Winamax FR (`#542`).
- Only exact lines already verified by Bet365, with defendable probability and positive Value, may advance.
- Up to five ranked eligible lines are checked against one multi-bookmaker payload (`#545`).
- The first ranked line retaining Bet365 and at least two additional distinct fresh bookmakers is selected.
- Missing statistics, historical coverage, exact-line consensus, evidence, risks or committee approval fails closed.
- PR `#551` can complete missing verified LIVE history on demand before private review, without bypassing provenance, season coverage or committee gates.

### Combinations

- Exactly two eligible records from distinct fixtures are required.
- Both legs must already be Bet365-verified and committee-approved in Shadow Ledger.
- The combined price is a theoretical multiplication until manually verified as a final Bet365 quote.
- A private human review is required before any controlled delivery.

### Production observability

- PR `#548` adds a read-only production mirror for the two public status endpoints.
- PR `#549` writes a bounded redacted mirror block into issues `#249`, `#254` and `#492` while preserving historical watcher content.
- PR `#552` expands mirror push triggers to include governed runtime, LIVE history, consensus, review, combinations, router and `wrangler.toml` changes.
- PR `#554` exposes the already-persisted redacted `pickLanes` status through `/api/operations/pick-status`.
- `pickLanes` contains only aggregate prematch, LIVE and combination counts, receipt-presence booleans, provider errors and `nearestBlocker` values.
- The public status must never expose candidate identity, teams, selections, odds, Shadow Ledger IDs, Telegram IDs, credentials or secrets.

## Professional report standard

Private review reports must use only grounded candidate fields and should include:

- event, competition, kickoff or current LIVE minute, market, selection and Bet365 price;
- model and implied probability;
- edge, expected Value, fair price and minimum acceptable entry;
- best observed price, bookmaker depth and dispersion;
- data-quality and confidence grades;
- historical, sporting, market and live evidence;
- verified late news and contextual signals;
- substantive sporting thesis;
- entry conditions and explicit invalidations;
- material risks and governed alternative markets;
- committee votes and active vetoes;
- responsible-betting language and review requirement.

Never invent missing metrics to make a report look more complete.

## Current production truth

### Readable evidence

The protected issue bodies and completed watcher artifacts currently available are older than the current runtime:

- issue `#249` still exposes run `29785079431`, which predates the current prematch/review architecture;
- issue `#254` still exposes run `29779888317`, with zero LIVE fixtures analysed and `API_FOOTBALL_RATE_LIMITED`;
- issue `#492` contains no provider-returned X `postId` and no independently verified follower analytics.

The old watcher results must not be treated as proof of the current production blocker after PRs `#538–#554`.

Both read-only Workers endpoints were opened again after `main` `fa1b4dbff1e025e596da66006ae84ddd0aa08e93`, but the hostname did not resolve from the CTO execution network. The direct failure was DNS resolution, not an application response. Absence of readable status is not evidence that Cloudflare did or did not produce a candidate.

### Nearest confirmed blocker

`CURRENT_PRODUCTION_STATUS_UNREADABLE`

The previous code-level observability blocker `PICK_LANE_STATUS_NOT_EXPOSED` is closed by PR `#554`. The next readable production response or successful mirror run must use:

- `pickLanes.prematch.nearestBlocker`;
- `pickLanes.live.nearestBlocker`;
- `pickLanes.combination.nearestBlocker`.

No current evidence proves any of the following:

- a prematch or LIVE candidate reached `PENDING_HUMAN_REVIEW`;
- a new Shadow Ledger record was written;
- a private Telegram review produced real `messageId` and `chatId` values;
- a two-leg combination review was delivered;
- X returned a real `postId` or attributable growth analytics.

## X policy

PRs `#486`, `#489`, `#510`, `#511` and `#521` implement governed automatic organic X publishing, protected reporting, redacted status and private operational notifications.

- Complete OAuth 1.0a credentials are required.
- Automatic content is limited to truthful, evidence-backed authority content.
- `PICK` remains excluded from automatic policy and requires human approval.
- Daily caps, spacing, idempotency, attribution and prohibited-claim controls remain active.
- Readiness is not publication. Success requires a provider-returned `postId`.
- Follower or engagement growth requires independently verifiable analytics.

## GitHub Actions incident

PR `#554` run `29886888561`, job `88819156449`, again completed with `steps=null`, no executable logs and no artifacts. This is infrastructure/observability failure, not an application-test result.

A merge exception is allowed only when all are true:

1. focused independent validation passes;
2. relevant broader checks pass where available;
3. exact-head Cloudflare Preview is green;
4. the PR is mergeable;
5. the exception and evidence are documented;
6. production is rechecked after merge.

For PR `#554`, exact-head Cloudflare Preview build `76603df6-a4ae-43af-ab86-9d474c7ac70c` was green, the PR was mergeable and independent executable contract validation passed 10/10 assertions. Do not use this exception for ordinary test failures with actionable logs.

## Data, intelligence, library and Bible

- PR `#452` defines the two-to-three-season football data contract.
- PR `#498` adds truthful coverage tracking; incomplete or conflicting slices remain blocked.
- Last-minute injury, suspension, lineup, travel, weather and tactical claims require source, freshness and contradiction handling.
- Library content must be lawful, licensed/open or summarized without copying protected works.
- Training material must retain provenance, learning objectives and assessment evidence.
- Bible and handoff changes must reflect confirmed code and production truth, not planned behavior.

## Immediate next work

1. Read `/api/operations/pick-status` from a network that resolves the Workers hostname, inspect the next private Telegram lane-status message, or inspect a successful production-mirror run triggered by current runtime files.
2. Confirm the served runtime is at least `fa1b4dbff1e025e596da66006ae84ddd0aa08e93`.
3. Read all three `pickLanes.*.nearestBlocker` values and correct only the first current blocker.
4. If `verifiedPrivateReceiptEver` or `pickLanes.overall.verifiedReceipts` is positive, confirm Álvaro received the private review message and preserve only receipt-presence proof publicly.
5. Do not change Bet365, three-bookmaker consensus, evidence, probability, Value or committee rules speculatively.
6. Confirm a combination review only after two eligible distinct-fixture records exist; never fabricate legs.
7. For X, require complete OAuth and a provider-returned `postId`; do not claim publication or growth from readiness alone.
8. Continue non-conflicting two-to-three-season data, last-minute intelligence, lawful library, training and Bible work without consuming protected provider quota.
9. After any material confirmed change, update this handoff and the relevant operational issue.

## GitHub working rules

- Use focused branches and PRs.
- Serialize changes to shared provider, decision and publication files.
- Inspect artifacts before changing provider logic.
- Prefer partial safe progress over speculative refactors.
- Never expose secrets, Telegram receipt values or private candidate information in public status.
- Never activate automatic betting or payments.
