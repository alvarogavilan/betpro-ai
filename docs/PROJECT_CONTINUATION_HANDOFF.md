# BetPro AI — Project Continuation Handoff

Updated: 2026-07-21
Repository: `alvarogavilan/betpro-ai`
Branch: `main`
Last confirmed main SHA before this documentation PR: `bd04119e7cc912f2b8ecd8c8cb93e9420d19ca1b`

## Working mode

ChatGPT acts as permanent CTO and continues directly on GitHub when access is available. GitHub, production issues, workflow runs and downloaded artifacts are the only source of truth. Do not restart the project from chat history, redesign the roadmap from zero or ask for routine confirmation.

BetPro AI operates in permanent parallel lanes. Picks are P0. Data, intelligence, library, marketing and Bible work may continue only when they do not delay, consume the provider capacity of or weaken the real-pick path.

## Immutable rules

- Bet365 is mandatory.
- Prematch candidates must start within 24 hours.
- A market consensus requires Bet365 plus at least two distinct real bookmakers with complete and fresh quotes.
- LIVE statistics are mandatory for LIVE candidates.
- Historical, sporting and market evidence are mandatory.
- A substantive sporting thesis is mandatory.
- Probability, Value, risk and alternative-market comparison remain governed.
- The committee retains real vetoes.
- Human review is mandatory before public pick publication.
- Shadow Ledger persistence precedes performance claims.
- Automatic betting and payments remain disabled.
- No fabricated odds, statistics, news, sources, research, followers, post IDs or track record.

## Primary objective

Generate repeatable, professional-quality football candidates; deliver every eligible candidate to Álvaro's private Telegram; record the human decision; publish only to the controlled destination selected by Álvaro; and measure CLV and settlement without modifying the original observation.

The lifecycle is not operationally complete until production returns a real private Telegram `messageId` and `chatId` for a current eligible candidate.

## CEO seven-lane programme

1. **Picks and Telegram:** LIVE, prematch and combinations; private review; controlled Gratis/Premium fanout.
2. **Football data:** normally three verified seasons, with two as the minimum supported evidence window.
3. **Marketing and social:** truthful, attributable organic growth without publishing unapproved picks.
4. **Lawful library and employee learning:** licensed/open sources, summaries, curricula and assessments.
5. **Last-minute intelligence:** verified news, injuries, suspensions, lineups, travel, weather and tactical context with contradiction handling.
6. **Living Bible:** architecture, decisions, rules, risks, completion gaps and stale-section diagnostics.
7. **Permanent multitasking:** all lanes continue, but provider and pick work always has priority.

## Telegram publication policy

PR #450 and PR #453 implement the governed lifecycle for LIVE, prematch and combinations.

- Every truly eligible candidate is sent automatically to Álvaro's private Telegram for review.
- Private delivery is not public approval.
- Rejection never publishes.
- Every approval records reviewer, source, time and destinations.
- Publication is idempotent per candidate/combination and destination.

### LIVE

- Private controls: approve or reject.
- An approved LIVE goes to Premium.
- Gratis receives at most two approved LIVE picks per natural day in `Europe/Madrid`.
- When the Gratis limit is reached, Premium continues and the Gratis skip is audited as `DAILY_FREE_LIVE_LIMIT_REACHED`.

### Prematch and combinations

Private controls allow Álvaro to choose:

- Gratis;
- Premium;
- both;
- reject.

## Professional pick report standard

PR #470 raised private reports to an auditable quantitative standard. Reports may include only grounded fields actually carried by the candidate:

- event, competition, kickoff, market, selection and Bet365 price;
- model and implied probability;
- edge, expected value and fair/minimum acceptable price;
- best observed quote, bookmaker depth and market dispersion;
- confidence and data-quality grades;
- historical, sporting, live and market evidence;
- verified news and contextual signals;
- professional sporting thesis;
- explicit invalidation and entry conditions;
- risks, alternative markets and reasons for rejection;
- committee votes and active vetoes;
- responsible-betting language and human-review requirement.

No report may invent missing metrics merely to look more complete.

## Three-season football data programme

PR #452 established the canonical two-to-three-season contract. PR #498 added a truthful operational coverage ledger.

Coverage includes competitions, teams, players, coaches, referees, matches, lineups, injuries, suspensions and stadiums. Each slice records source rights, provenance, integration state, freshness, conflicts, verified counts and completeness. Stale, conflicting or sub-90% slices are blocked from being described as complete or used silently as pick evidence. The ledger emits prioritized ingestion work instead of fabricating missing history.

## Library and employee learning

PR #465 expanded the lawful library and measurable employee curricula. Protected works must not be copied unlawfully. Knowledge must retain source, licence, provenance, summary, learning objectives, assessment evidence and applicable department.

## Last-minute intelligence

PR #457 governs verified late intelligence before committee approval. Injury, lineup, suspension, travel, weather, tactical and market-moving claims require source verification, freshness and contradiction handling. Unknown or conflicting information remains visible and may block a candidate.

## Bible and memory

PR #494 added read-only completeness diagnostics to the protected interactive Bible. It reports:

- missing required sections;
- duplicate section IDs;
- incomplete body, provenance, references, tags or update dates;
- stale sections;
- the exact blockers preventing the Bible from being considered current.

Canonical Bible content remains the source of truth and the audit performs no external mutation.

## Marketing and X

PR #486 and PR #489 added governed automatic organic X publishing policy and defaults. PR #495 added the protected production-readiness workflow, and PR #500 added isolation tests.

The workflow:

- reads protected automatic readiness;
- schedules and processes one governed growth post only when readiness is true;
- safely skips when OAuth, policy or governance is incomplete;
- is isolated from picks, Telegram, betting and payments;
- uploads redacted evidence;
- records a verified provider `postId` in issue #492.

No marketing success or follower acquisition may be claimed until issue #492 contains a real verified post ID or independently verified analytics.

## First real shadow pick confirmed historically

A real production-safe prematch candidate was previously generated and persisted in the immutable Shadow Ledger:

- Londrina vs Botafogo;
- Brazil Série B;
- Londrina match winner;
- Bet365 reference 3.00;
- best observable quote 3.25 Matchbook;
- historical, sporting and market evidence joined;
- committee approved without veto;
- proposal `PENDING_HUMAN_REVIEW`;
- shadow state `SHADOW_PENDING_HUMAN_REVIEW`.

This proves one historical pipeline traversal. It does not prove repeatability, current delivery, profitability or Telegram operation.

## Recent pick-engine milestones

- #440: Telegram readiness recognizes alert credential aliases.
- #441: Odds-API.io reset metadata controls cooldown.
- #442–#446: bounded shared Bet365 catalog reuse, LIVE recovery and freshness.
- #448: LIVE and prematch provider watchers share concurrency.
- #449: bounded consensus recovery from free event overlap.
- #455/#462: distributed and account-selected consensus recovery.
- #466: reuse Bet365 already carried by a provider event.
- #469: complete a third bookmaker from a named API-Football operator.
- #472: inspect a second fixture when the first lacks complete fresh consensus.
- #476/#477: remove wasteful Bet365 diagnostic retries and reserve requests for the governed pipeline.
- #482/#487: restore official bounded API-Football prematch ingestion and discard unsafe/stale URL filters.
- #485/#496: provide auditable temporary recovery units to both The Odds API and API-Football.
- #488: expose provider execution and quota in the production issue.
- #491: allow API-Football to supply up to two distinct real bookmaker peers, preserving Bet365 plus three-book minimum.

## Latest confirmed production truth

Issue #249 last completed run `29785079431` on SHA `3410d305f02461441f3f7137552ca17cfbb06fe1`.

- The normal provider budgets had already been exhausted before the repaired consensus could be fully exercised.
- The bounded recovery opened two API-Football units.
- API-Football was attempted but rejected the call because its subscription minute limit was active.
- No events, opportunities, candidate, Shadow Ledger record or Telegram delivery were produced in that attempt.
- One internal API-Football recovery unit remained after attempt 2.
- A third rerun did not execute workflow steps or create an artifact and must not be treated as a provider attempt.
- Both daily internal budgets reset at `2026-07-20T23:59:59.999Z`, equivalent to 02:00 on 2026-07-21 in Madrid.

An exact post-reset production continuation is scheduled for 02:07 Madrid, in addition to the hourly CTO continuation task.

## Immediate next work

1. After the 02:00 Madrid reset, inspect current `main`, open PRs, CI and issues #249/#254 before triggering or trusting a run.
2. Run the current prematch watcher once with renewed governed budgets.
3. Inspect the complete artifact, especially provider attempts, selected consensus, enriched candidate, evidence join, committee result, Shadow Ledger and private Telegram delivery.
4. If consensus succeeds but evidence cannot resolve the exact fixture, recreate PR #473 on current main and merge only with green CI.
5. Continue only from the nearest named blocker; do not speculate across later stages.
6. Do not claim success until `privateReviewDelivery.messageId` and `privateReviewDelivery.chatId` are non-null and the candidate is current.
7. After the prematch receipt, verify LIVE, combinations, destination buttons and the two-LIVE Gratis cap with governed records.
8. Review issue #492 for an actual X `postId`; otherwise report the exact readiness blockers.
9. Continue prioritized three-season ingestion jobs from the coverage ledger.
10. Keep this handoff and the living Bible synchronized with every production-confirmed material change.

## GitHub rules

- Inspect `main`, open PRs, CI, workflows, issues and production artifacts before acting.
- Use focused branches and PRs.
- Serialize changes to shared provider, decision and publication files.
- Merge only with required CI green.
- Never claim unverified production behavior.
- Do not bypass internal provider budgets or external quota controls.
- Close duplicate/superseded PRs instead of stacking overlapping implementations.

## New chat sentence

Continuamos BetPro AI desde `docs/PROJECT_CONTINUATION_HANDOFF.md`, `docs/governance/PERMANENT_MULTILANE_CHARTER.md` y `docs/governance/INTERACTIVE_BIBLE_AND_AUTONOMOUS_DIRECTOR.md` en `alvarogavilan/betpro-ai`. Actúa como CTO permanente, usa GitHub y producción como única fuente de verdad, conserva todos los carriles, da prioridad absoluta a los picks y continúa directamente sin reiniciar ni pedir confirmación entre pasos.