# BetPro AI — Project Continuation Handoff

Updated: 2026-07-20
Repository: alvarogavilan/betpro-ai
Branch: main
Last confirmed main SHA before this documentation PR: `9084d1b4a72ddc8812afaf52d67bdef9eb7365e6`

## Working mode

ChatGPT acts as CTO and continues directly on GitHub when access is available. GitHub and production artifacts are the source of truth. Do not restart the project or redesign the roadmap from zero. Routine technical steps proceed autonomously. Stop only for a real CEO decision, unavailable credentials or permissions, or a safety boundary.

BetPro AI operates in permanent parallel lanes. Picks remain P0; independent data, intelligence, library, marketing and Bible work may continue only when it does not delay or weaken the real-pick path. The permanent governance source is `docs/governance/PERMANENT_MULTILANE_CHARTER.md`.

## Immutable rules

- Bet365 mandatory.
- Prematch maximum 24 hours.
- Live statistics mandatory for LIVE candidates.
- Historical, sporting and market evidence mandatory.
- Sporting thesis mandatory.
- Probability, Value and risk comparison remain governed.
- Committee with real vetoes.
- Human review mandatory before public publication.
- Shadow Ledger before performance claims.
- Payments disabled.
- Automated betting disabled.
- No fabricated odds, statistics, news, sources or track record.

## Primary objective

Generate repeatable real professional-quality football candidates, deliver every eligible candidate to Álvaro's private Telegram, record the human decision, publish only to the selected controlled destination, and measure CLV and settled outcome without altering the original observation.

## Permanent parallel lanes

1. First Real Pick: providers, Bet365, evidence, probability, Value, committee, `PENDING_HUMAN_REVIEW`, Telegram review, Shadow Ledger, CLV and outcome.
2. Football Knowledge Base: competitions, clubs, players, coaches, referees, stadiums, tactics, lineups, injuries and historical context.
3. Knowledge Library: lawful books, papers, datasets, encyclopedias, manuals, official documentation, summaries and provenance.
4. BetPro University: validated learning units, department curricula, assessments and evidence of usable knowledge.
5. BetPro Intelligence Platform: specialist agents, retrieval, memory, model routing and evaluations.
6. System Doctor: synthetic checks, failure classification, bounded retries, cache rules and provider incidents.
7. Marketing and Growth: truthful X/Telegram content, analytics, attribution and funnel development.
8. Product and CEO Experience: protected interfaces for picks, library, research and operational review.
9. Infrastructure and Security: Cloudflare, GitHub Actions, KV, secrets, auditability, reliability and cost control.
10. Bible and Memory: architecture, roadmap, decisions, risks, completed work and blockers synchronized with code.
11. Research Watch: lawful data, research, APIs, methods and publications.
12. Compliance and Rights: licences, copyright, privacy, provenance and responsible betting.

## Telegram publication policy

PR #450 and PR #453 implement the governed lifecycle for LIVE, prematch and combinations.

- Every truly eligible candidate is sent automatically to Álvaro's private Telegram for review.
- Private delivery is not public approval.
- Rejection never publishes.
- Every approval records reviewer, source, time and destinations.
- Publication is idempotent per candidate/combination and destination.

### LIVE

- Private controls: Approve LIVE or Reject.
- An approved LIVE goes to Premium.
- Gratis receives at most two approved LIVE picks per natural day in `Europe/Madrid`.
- When the Gratis limit is reached, Premium continues and the skip is audited as `DAILY_FREE_LIVE_LIMIT_REACHED`.

### Prematch and combinations

Private controls allow Álvaro to choose:

- Gratis;
- Premium;
- both;
- reject.

Production receipt with a real Telegram `messageId` and `chatId` must still be observed before declaring the lifecycle operationally complete.

## Three-season football data programme

PR #452 added the canonical programme for normally three competition-specific seasons, with two verified seasons as the minimum evidence window where supported.

Coverage includes competitions, teams, players, coaches, referees, matches, lineups, injuries, suspensions and stadiums. Records require provenance, licence, verification, freshness, metrics and conflict handling. Missing data remains a named blocker and is never silently fabricated or imputed.

This milestone defines the contract and completeness gates. It does not claim that every domain and competition is already fully ingested.

## First real shadow pick confirmed

The first real production-safe prematch candidate was generated and persisted in the immutable Shadow Ledger.

- Event: Londrina vs Botafogo.
- Competition: Brazil Série B.
- Selection: Londrina match winner.
- Bet365 reference: 3.00.
- Best observable quote at observation: 3.25 Matchbook.
- Historical, sporting and market evidence joined.
- Committee approved with no veto.
- Proposal state: `PENDING_HUMAN_REVIEW`.
- Shadow state: `SHADOW_PENDING_HUMAN_REVIEW`.
- Immutable record ID: `83334ecd8da6252ae1df4fb1e91f09ca:match_winner:home:2026-07-17t23:44:45-272z`.
- External effects executed: false at original observation.

This proves one real prematch path through Bet365, evidence, committee and Shadow Ledger. It does not prove repeatability, delivery, profitability or publication.

## Recent confirmed engineering milestones

- PR #440: private Telegram readiness recognizes alert credential aliases.
- PR #441: Odds-API rate-limit reset metadata controls cooldown.
- PR #442: bounded shared Bet365 catalog reuse for LIVE.
- PR #443 and #444: two-fixture bounded LIVE statistics recovery.
- PR #445 and #448: LIVE and prematch provider watchers no longer execute simultaneously.
- PR #446: stale shared Bet365 catalogs refresh after the normal 10-minute freshness TTL.
- PR #447: governed DNB and double-chance comparison from exact Bet365 prices.
- PR #449: bounded consensus recovery from free event overlap when paid odds calls fail.
- PR #450: immutable private approval before Telegram publication for all governed pick types.
- PR #452: canonical two-to-three-season football statistics coverage contract.
- PR #453: CEO destination controls and two-LIVE-per-day Gratis cap.

## Latest production evidence visible at documentation time

### Prematch watcher

Issue #249 last exposed run `29770273030` on SHA `b1a223bd7997aeb6e3f31e91aba05df3c5b03e13`.

- State: `FIRST_PICK_NOT_READY`.
- Stage: `CONTEXTUAL_PROPOSAL`.
- Nearest blocker: `ALL_PROVIDERS_FAILED`.
- Provider returned zero opportunities.
- No candidate or private review delivery was produced.
- The summary did not classify an active provider incident, so the run artifact must be inspected before changing provider logic.

### LIVE watcher

Issue #254 last exposed run `29766910877` on SHA `8605a8d8d816a797bd71328fadf4709439de7287`.

- API-Football was healthy and returned six LIVE fixtures.
- Odds-API.io Bet365 lookup was suppressed by the existing shared cooldown.
- No Bet365 fixture matched in that cycle.
- Nearest blocker: `BET365_LIVE_EVENT_NOT_FOUND`.
- No candidate or Telegram delivery was produced.

These are time-specific observations, not permanent diagnoses. Re-read both issues and their newest artifacts before every new fix.

## Immediate next work

1. Observe the newest post-PR #453 watcher runs and inspect artifacts.
2. Fix only the nearest real pick blocker; do not speculate across later stages.
3. Confirm private, Gratis and Premium readiness from production truth.
4. Observe a real candidate delivered to the private Telegram with actual `messageId` and `chatId`.
5. Verify destination buttons and the two-LIVE Gratis cap with real governed records.
6. Continue ingestion manifests and provider/rights coverage for the three-season programme.
7. Add verified last-minute injury, lineup, suspension, travel, weather and tactical signals with contradiction handling.
8. Expand the lawful library and employee curricula without storing protected works unlawfully.
9. Activate truthful marketing only when credentials, approval and attribution are ready; never promise followers or returns.
10. Keep the living Bible synchronized with every confirmed material change.

## GitHub rules

- Inspect main, open PRs, CI, workflows, issues and production artifacts before acting.
- Use focused branches and PRs.
- Serialize changes to shared provider, decision and publication files.
- Merge only with required CI green.
- Never claim unverified production behavior.
- Update the Bible or this handoff after confirmed material changes.

## New chat sentence

Continuamos BetPro AI desde `docs/PROJECT_CONTINUATION_HANDOFF.md`, `docs/governance/PERMANENT_MULTILANE_CHARTER.md` y `docs/governance/INTERACTIVE_BIBLE_AND_AUTONOMOUS_DIRECTOR.md` en `alvarogavilan/betpro-ai`. Actúa como CTO, usa GitHub y producción como fuente de verdad, conserva todos los carriles, da prioridad absoluta a los picks y continúa directamente sin reiniciar ni pedirme confirmación entre pasos.