# BetPro AI — Project Continuation Handoff

Updated: 2026-07-21
Repository: `alvarogavilan/betpro-ai`
Branch: `main`
Current confirmed runtime-bearing main SHA: `96ce5d5bd6f246b6a66d1e0e775d41cdd1aab98b`

## Source of truth

GitHub, Cloudflare production, protected workflow artifacts and persisted KV status are the only sources of truth. Chat history is not authoritative. Before every change, inspect `main`, open PRs, CI, workflows, issues `#249`, `#254` and `#492`, current artifacts and both public read-only status endpoints:

- `GET /api/operations/pick-status`
- `GET /api/marketing/x/status`

Never claim a pick delivery without a real private Telegram `messageId` and `chatId`. Never claim X publication or follower growth without a real provider `postId` or verified analytics.

## Immutable rules

- Bet365 is mandatory.
- Market consensus requires Bet365 plus at least two distinct real bookmakers with complete fresh quotes.
- Prematch candidates must begin within 24 hours.
- LIVE candidates require current live statistics and fresh Bet365 quotes.
- Historical, sporting and market evidence are mandatory.
- Probability, Value, risk, entry price and alternative markets remain governed.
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

## Telegram lifecycle

PRs `#450` and `#453` implement governed review and destination controls.

- Every truly eligible candidate goes first to Álvaro's private Telegram.
- Private delivery is not public approval.
- Rejection never publishes.
- Approval records reviewer, source, time and destinations.
- Publication is idempotent per candidate and destination.
- LIVE approvals go to Premium and at most two per Madrid day to Gratis.
- Prematch and combinations allow Gratis, Premium, both or reject.

PR `#515` connected the Cloudflare cron to the governed private-review lifecycle:

1. validate canonical fixture identity, Bet365, three-bookmaker consensus, evidence, committee, thesis and risks;
2. persist `SHADOW_PENDING_HUMAN_REVIEW` first;
3. send the private Telegram review message and buttons;
4. persist the real Telegram receipt;
5. remain idempotent across later cron cycles.

PR `#516` restored the public pick-status route and current private-review status. PR `#517` preserved verified receipt evidence across later no-pick cycles. PR `#518` separated the current attempt from immutable proof of the first verified Telegram receipt.

PR `#526` forwards every eligible prematch pick from a completed provider cycle instead of discarding all but `bestPick`. The batch is deduplicated, sequential and bounded by `BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE`.

PR `#528` connects the remaining governed lanes:

- LIVE radar runs on every safe 15-minute trigger, including prematch adaptive-cadence skips;
- only the best exact LIVE line with current statistics, defendable probability, positive Value, fresh Bet365 and at least two additional distinct bookmakers may advance;
- real historical profiles for both teams, sporting and market evidence, explicit risks and committee approval/no vetoes remain mandatory;
- every eligible LIVE candidate uses the same Shadow Ledger and private-review handoff;
- combinations are generated idempotently from exactly two eligible records belonging to distinct fixtures and are sent only for private human review.

Public status exposes only booleans, timestamps and bounded blocker metadata. It never exposes candidate identity, odds, Shadow Ledger IDs, Telegram identifiers or secrets.

## Professional report standard

Private review reports must use only grounded candidate fields and should include:

- event, competition, kickoff or current LIVE minute, market, selection and Bet365 price;
- model probability and implied probability;
- edge, expected value, fair price and minimum acceptable entry;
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

## Provider and consensus milestones

- `#441`: provider reset metadata controls cooldown.
- `#442–#446`: bounded Bet365 reuse, LIVE recovery and freshness.
- `#449`: bounded consensus recovery from free event overlap.
- `#455/#462`: distributed and account-selected consensus recovery.
- `#466`: reuse fresh Bet365 already embedded in a provider event.
- `#469`: complete a missing peer from a named API-Football bookmaker.
- `#476/#477`: remove wasteful Bet365 diagnostics and reserve requests for the real pipeline.
- `#482/#487`: official bounded API-Football ingestion and safe URL handling.
- `#491`: API-Football may supply up to two distinct real peers when Odds-API.io returns only Bet365.
- `#506`: API-Football minute-limit text is classified as `RATE_LIMITED` and uses the existing cooldown.
- `#512`: Cloudflare cron detects configured real providers by credentials instead of the obsolete legacy URL.
- `#513`: read-only redacted pick cron status.
- `#524`: configured cron provider requests explicitly authorize remote execution.
- `#525`: production feed and governed dry-run cron flags are committed with secrets preserved by `keep_vars`.
- `#526`: all eligible prematch candidates are handed to private review.
- `#528`: governed LIVE and two-leg combination review lanes are connected to the production cron.

## Current production truth

### Prematch

Issue `#249` still contains the last completed protected Actions artifact, run `29785079431`. That run predates PRs `#512–#528` and must not be treated as the current Cloudflare cron result.

The last completed artifact showed:

- no candidate;
- API-Football minute-limit rejection;
- no Shadow Ledger write for that run;
- no private Telegram receipt.

Current `main` executes configured remote provider cycles and forwards every eligible prematch candidate through Shadow Ledger to private Telegram review. No current production `messageId` and `chatId` have been verified through the available network, so delivery success remains unproven.

### LIVE

Current `main` executes the governed LIVE lane every safe 15-minute trigger and fails closed on missing current statistics, exact Bet365 line, two additional bookmakers, historical profiles, evidence, Value, risks or committee approval. Issue `#254` contains the implementation checkpoint, but no new production LIVE `messageId` and `chatId` have yet been verified.

### Combinations

Current `main` can create an idempotent combination only when exactly two distinct-fixture individual records are already eligible and in Shadow Ledger. It then requests private Telegram review. A combination is not evidence that the exact combined Bet365 bet was placed; betting remains disabled and human review remains mandatory.

### X

PRs `#486`, `#489`, `#510` and `#511` implement governed automatic organic X publishing, protected reporting and read-only redacted status.

Automatic policy:

- is limited to evidence-backed authority content;
- excludes automatic `PICK` publication;
- requires complete OAuth credentials;
- applies daily caps, spacing, idempotency and attribution;
- blocks guaranteed-profit and risk-free claims.

Issue `#492` still has no verified provider `postId`. No publication or follower-growth success may be claimed.

## GitHub Actions incident

PR `#528` exact-head run `29822073880` and rerun job `88608439528` again created a job with `steps=null` and no logs. When this exact infrastructure failure occurs, a merge exception is allowed only after all of the following are true:

1. focused independent validation passes;
2. relevant broader tests pass where available;
3. exact-head Cloudflare Preview is green;
4. the PR is mergeable;
5. the exception and evidence are documented;
6. production is rechecked after merge.

For `#528`, exact-head Cloudflare Preview build `6b61daa4-2fdd-4eac-b82e-5b9a680568ba` was green and independent executable validation passed 9 assertions. Do not use this exception for ordinary test failures with actionable logs.

## Data, intelligence, library and Bible

- PR `#452` defines the two-to-three-season football data contract.
- PR `#498` adds truthful coverage tracking; incomplete or conflicting slices must remain blocked.
- Last-minute injury, suspension, lineup, travel, weather and tactical claims require source, freshness and contradiction handling.
- Library content must be lawful, licensed/open or summarized without copying protected works.
- Training material must retain provenance, learning objectives and assessment evidence.
- Bible and handoff changes must reflect confirmed code and production truth, not planned behavior.

## Immediate next work

1. Read `/api/operations/pick-status` from a network that resolves the Workers domain after main SHA `96ce5d5bd6f246b6a66d1e0e775d41cdd1aab98b` is serving production.
2. If `verifiedPrivateReceiptEver` is true, confirm the private Telegram message was actually received and preserve the receipt evidence.
3. If there is no receipt, inspect prematch and LIVE lane counts, current private-review result, scheduler source and normalized provider error to identify the nearest real blocker.
4. Fix only that observed blocker; do not change thresholds, Bet365, three-bookmaker consensus, evidence, Value or committee rules speculatively.
5. Confirm a combination review only after two eligible distinct-fixture individual records exist; never fabricate legs to force a combination.
6. Read `/api/marketing/x/status`; do not claim X success without a real `postId`.
7. After any material confirmed change, update this handoff and the relevant operational issue.

## GitHub working rules

- Use focused branches and PRs.
- Serialize changes to shared provider, decision and publication files.
- Inspect artifacts before changing provider logic.
- Prefer partial safe progress over speculative refactors.
- Never expose secrets, Telegram receipt values or private candidate information in public status.
- Never activate automatic betting or payments.
