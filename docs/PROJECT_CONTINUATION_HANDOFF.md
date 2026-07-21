# BetPro AI — Project Continuation Handoff

Updated: 2026-07-21
Repository: `alvarogavilan/betpro-ai`
Branch: `main`
Current confirmed main SHA: `2d4a579489b1ac157ee939935be46859a1e7e275`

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

Public status exposes only booleans, timestamps and bounded blocker metadata. It never exposes candidate identity, odds, Shadow Ledger IDs, Telegram identifiers or secrets.

## Professional report standard

Private review reports must use only grounded candidate fields and should include:

- event, competition, kickoff, market, selection and Bet365 price;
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

## Current production truth

### Prematch

Issue `#249` still contains the last completed protected Actions artifact, run `29785079431`. That run predates PRs `#512–#518` and must not be treated as the current Cloudflare cron result.

The last completed artifact showed:

- no candidate;
- API-Football minute-limit rejection;
- no Shadow Ledger write for that run;
- no private Telegram receipt.

Current `main` can execute the real provider cron and hand off eligible picks, but no current production `messageId` and `chatId` have been verified through the available evidence. The public Workers domain was not resolvable from the latest CTO execution environment, so absence of a readable status is not proof of absence of a cron result.

### LIVE

Issue `#254` still exposes an older LIVE run with `API_FOOTBALL_RATE_LIMITED`, zero analyzed events and no Bet365-verified LIVE candidate. Re-read the issue and newest artifacts before changing LIVE logic.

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

Recent CI runs, including run `29805024232` for PR `#518`, created a job but started no steps and produced no logs. When this exact infrastructure failure occurs, a merge exception is allowed only after all of the following are true:

1. focused independent validation passes;
2. relevant broader tests pass where available;
3. exact-head Cloudflare Preview is green;
4. the PR is mergeable;
5. the exception and evidence are documented;
6. production is rechecked after merge.

Do not use this exception for ordinary test failures with actionable logs.

## Data, intelligence, library and Bible

- PR `#452` defines the two-to-three-season football data contract.
- PR `#498` adds truthful coverage tracking; incomplete or conflicting slices must remain blocked.
- Last-minute injury, suspension, lineup, travel, weather and tactical claims require source, freshness and contradiction handling.
- Library content must be lawful, licensed/open or summarized without copying protected works.
- Training material must retain provenance, learning objectives and assessment evidence.
- Bible and handoff changes must reflect confirmed code and production truth, not planned behavior.

## Immediate next work

1. Read `/api/operations/pick-status` from a network that resolves the Workers domain.
2. If `verifiedPrivateReceiptEver` is true, confirm the private Telegram message was actually received and preserve the receipt evidence.
3. If there is no receipt, use `privateReview`, scheduler source, counts and normalized provider error to identify the nearest real blocker.
4. Fix only that blocker; do not change thresholds, Bet365, three-bookmaker consensus, evidence or committee rules speculatively.
5. Read `/api/marketing/x/status`; do not claim X success without a real `postId`.
6. Keep LIVE, statistics, last-minute intelligence, lawful library, training and Bible work moving only when it does not consume P0 provider capacity.
7. After any material confirmed change, update this handoff and the relevant operational issue.

## GitHub working rules

- Use focused branches and PRs.
- Serialize changes to shared provider, decision and publication files.
- Inspect artifacts before changing provider logic.
- Prefer partial safe progress over speculative refactors.
- Never expose secrets, Telegram receipt values or private candidate information in public status.
- Never activate automatic betting or payments.
