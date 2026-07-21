# BetPro AI — Project Continuation Handoff

Updated: 2026-07-21 02:30 Europe/Madrid
Repository: `alvarogavilan/betpro-ai`
Branch: `main`
Last confirmed main SHA before this documentation branch: `da9956bf84b36123d0dcbe3a69bd2b0e6c20e226`

## Working mode

ChatGPT acts as permanent CTO and continues directly on GitHub when access is available. GitHub, Cloudflare production, current issues, workflow runs and downloaded artifacts are the only source of truth. Do not restart from chat history, redesign the roadmap from zero or request routine confirmation.

BetPro AI operates through seven permanent CEO lanes. Picks are P0. Other lanes may advance only when they do not consume provider capacity, weaken governance or delay the current real-pick path.

## Immutable rules

- Bet365 is mandatory.
- Prematch candidates must start within 24 hours.
- Market consensus requires Bet365 plus at least two distinct real bookmakers with complete and fresh quotes.
- LIVE statistics are mandatory for LIVE candidates.
- Historical, sporting and market evidence are mandatory.
- A substantive sporting thesis is mandatory.
- Probability, Value, risk and alternative-market comparison remain governed.
- The committee retains real vetoes.
- Human review is mandatory before public pick publication.
- Shadow Ledger persistence precedes performance claims.
- Automatic betting and payments remain disabled.
- No fabricated odds, statistics, news, research, post IDs, followers, results or track record.

## Primary objective

Generate repeatable professional-quality football candidates, deliver every eligible candidate to Álvaro's private Telegram, record the human decision, publish only to the controlled destination chosen by Álvaro and measure CLV and settlement without modifying the original observation.

The lifecycle is not operationally complete until production returns a real private Telegram `messageId` and `chatId` for a current eligible candidate.

## Seven CEO lanes

1. **Picks and Telegram:** LIVE, prematch and combinations; Bet365; consensus; evidence; model; Value; committee; private review; controlled Gratis/Premium fanout; Shadow Ledger; CLV and settlement.
2. **Football data:** normally three verified seasons, with two as the minimum supported evidence window; competitions, teams, players, coaches, referees, lineups, injuries, suspensions and stadiums.
3. **Marketing and social:** truthful and attributable organic growth on X and Telegram; no invented followers, results or publication receipts.
4. **Lawful library and employee learning:** licensed/open sources, summaries, provenance, curricula and assessments; no unlawful copying of protected works.
5. **Last-minute intelligence:** verified news, injuries, suspensions, lineups, travel, weather and tactical context with freshness and contradiction handling.
6. **Living Bible and memory:** architecture, decisions, rules, risks, completed work, gaps, stale sections and source-of-truth synchronization.
7. **Permanent multitasking and operations:** provider health, GitHub, Cloudflare, KV, secrets, diagnostics, security, costs and auditable continuation.

## Telegram publication policy

PR #450 and PR #453 implement the governed lifecycle for LIVE, prematch and combinations.

- Every truly eligible candidate is sent automatically to Álvaro's private Telegram for review.
- Private delivery is not public approval.
- Rejection never publishes.
- Every approval records reviewer, source, time and destinations.
- Publication is idempotent per candidate/combination and destination.
- LIVE approval can reach Premium; Gratis receives at most two approved LIVE picks per natural day in `Europe/Madrid`.
- Prematch and combination controls allow Gratis, Premium, both or reject.

A historical duplicate/delivery flag without a provider `messageId` and `chatId` is not accepted as proof of receipt.

## Historical real shadow candidate

A real production-safe prematch candidate previously traversed Bet365, evidence and committee and was persisted in the immutable Shadow Ledger:

- Londrina vs Botafogo;
- Brazil Série B;
- Londrina match winner;
- Bet365 reference 3.00;
- best observed quote 3.25 Matchbook;
- historical, sporting and market evidence joined;
- committee approved without veto;
- proposal `PENDING_HUMAN_REVIEW`;
- shadow state `SHADOW_PENDING_HUMAN_REVIEW`.

This proves one historical pipeline traversal. It does not prove repeatability, current Telegram delivery, profitability or publication.

## Current pick-engine architecture and recent milestones

- #440: Telegram private-readiness aliases fixed.
- #441: Odds-API.io reset metadata controls cooldown.
- #442–#446: bounded Bet365 catalog reuse, LIVE recovery and freshness.
- #448: LIVE and prematch provider watchers share concurrency.
- #449: bounded consensus recovery from free event overlap.
- #450/#453: governed private review and CEO destination controls.
- #466: reuse Bet365 already carried by the provider event.
- #469: API-Football can supply a named complete third bookmaker.
- #472: inspect a second fixture when the first lacks fresh complete consensus.
- #476/#477: remove wasteful Bet365 diagnostic calls and reserve requests for the governed pipeline.
- #482: official bounded API-Football prematch discovery.
- #485: reserve one quote unit for the confirmed pipeline.
- #488: expose provider execution and quota in the production watcher.
- #491: API-Football can supply one or two missing real bookmaker peers, never more than required, while preserving the three-book minimum.
- #506: classify API-Football minute limits as `RATE_LIMITED`.
- #512: Cloudflare cron recognizes key-based real providers instead of requiring the obsolete legacy URL.
- #513: read-only redacted public cron status at `/api/operations/pick-status`.

## Current X/marketing architecture and recent milestones

- #474: controlled queue and attribution diagnostics.
- #486: governed `AUTOMATIC_POLICY` publication through OAuth 1.0a and the official X post endpoint.
- #489: queue and automatic-policy defaults enabled; maximum four authority posts per Madrid day and at least 90 minutes apart.
- Automatic policy is limited to evidence-backed INSIGHT, MATCH, ODDS and THREAD content.
- `PICK` is excluded from automatic policy and still requires human approval.
- Guaranteed-profit, risk-free and similar deceptive claims are blocked.
- #495/#500: protected production-readiness workflow and isolation tests.
- #509/#510: fail-safe and independent redacted X reporting.
- #511: read-only redacted public X status at `/api/marketing/x/status`.

No X publication or follower growth may be claimed until production exposes a real provider `postId` or independently verified analytics. At this handoff timestamp no real X `postId` had been observed.

## Current production truth

### GitHub Actions incident

Recent PR and watcher jobs have repeatedly been created but failed before any step started, with no logs or artifacts. This is treated as an infrastructure incident, not automatic evidence that code failed.

A merge exception is permitted only when all of the following exist:

- focused independent tests pass;
- syntax/YAML validation passes where applicable;
- Cloudflare Preview is green for Worker changes;
- the PR is mergeable;
- the exception and evidence are documented on the PR;
- no immutable safety or quality rule is weakened.

### Prematch

Issue #249 still shows the last completed pre-reset Actions run `29785079431`. That run had exhausted the previous UTC day's internal provider budgets and encountered the real API-Football minute limit. It produced no current candidate or Telegram receipt.

Internal quota keys reset by UTC date. PR #512 corrected Cloudflare cron source selection so the `*/15` production cron can use real configured providers without `BETPRO_FEED_PROVIDER_URL`. The first post-fix cycle was scheduled for 02:30 Madrid on 2026-07-21 and its result was still being observed at this handoff timestamp.

### LIVE

Issue #254 still exposes an older Actions run blocked by `API_FOOTBALL_RATE_LIMITED`; Actions has not supplied a newer verified result. LIVE remains governed by mandatory current statistics and Bet365 market verification.

### X

Issue #492 has not yet exposed a real `postId`. Public status and independent reporting are now available, but automatic X must remain described as unverified until production shows OAuth readiness and a real provider post identifier.

## Public read-only operational proofs

- `/api/operations/pick-status`: cron enabled/source/freshness, aggregate event/opportunity/pick counts and normalized provider error; no candidate identity, teams, market, selection, odds, raw errors or publication controls.
- `/api/marketing/x/status`: automatic readiness, generic blockers, queue counts and last verified automatic post ID/time; no credentials, content or publication controls.

These endpoints are diagnostic only and execute no external effects.

## Open PR policy

PR #473 remains a draft only. It reuses exact API-Football fixture identity for evidence and must not be merged unless production proves evidence resolution is the nearest blocker after real provider, Bet365 and consensus stages succeed.

No quota-bypass PR is acceptable. Provider allowances and cooldowns must be respected rather than bypassed.

## Immediate next work

1. Read the first completed Cloudflare cron result after #512 through `/api/operations/pick-status` and KV-backed diagnostics.
2. If a pick is present, continue through evidence, probability, Value, risk, committee, Shadow Ledger and private Telegram delivery.
3. If no pick is present, correct only the normalized nearest provider/market blocker; do not relax thresholds.
4. Read `/api/marketing/x/status`; if OAuth is incomplete, configure the missing production credentials outside GitHub. If ready, require a real `postId` before declaring X automatic.
5. Verify private, Gratis and Premium Telegram readiness from production truth.
6. Observe a current private Telegram receipt with actual `messageId` and `chatId`.
7. Continue the football-data, intelligence, lawful-library, learning, Bible and security lanes without consuming pick-provider capacity.
8. Regenerate this handoff after the post-02:30 production result; do not merge stale truth.

## GitHub rules

- Inspect main, open PRs, CI, workflows, issues, production statuses and artifacts before acting.
- Use focused branches and PRs.
- Serialize changes to shared provider, decision and publication files.
- Normal policy is merge only with required CI green.
- During the documented pre-step Actions incident, use only the bounded evidence exception above.
- Never claim unverified production behavior.
- Synchronize the living Bible or this handoff after confirmed material changes.

## New chat sentence

Continuamos BetPro AI desde `docs/PROJECT_CONTINUATION_HANDOFF.md`, `docs/governance/PERMANENT_MULTILANE_CHARTER.md` y `docs/governance/INTERACTIVE_BIBLE_AND_AUTONOMOUS_DIRECTOR.md` en `alvarogavilan/betpro-ai`. Actúa como CTO, usa GitHub y producción como fuente de verdad, conserva los siete carriles, da prioridad absoluta a picks y continúa directamente sin reiniciar ni pedirme confirmación entre pasos.