# BetPro AI — Project Continuation Handoff

Updated: 2026-07-20
Repository: alvarogavilan/betpro-ai
Branch: main

## Working mode

ChatGPT acts as CTO and continues directly on GitHub when access is available. Do not restart the project or redesign the roadmap from zero. Routine technical steps proceed autonomously. Stop only for a real CEO decision, unavailable credentials or permissions, or a safety boundary.

BetPro AI always operates in permanent parallel lanes. New work is prioritized, never allowed to silently replace established lanes. The permanent governance source is `docs/governance/PERMANENT_MULTILANE_CHARTER.md`.

## Immutable rules

- Picks are the absolute operational priority until the real candidate flow is stable.
- Bet365 mandatory.
- Prematch maximum 24 hours.
- Live statistics mandatory for live candidates.
- Historical, sporting and market evidence mandatory.
- Sporting thesis mandatory.
- Real committee vetoes.
- Human review mandatory.
- Shadow Ledger before performance claims.
- Payments disabled.
- Automated betting disabled.
- External publishing only through explicit approved controls.

## Primary objective

Reach the first operational version capable of generating real professional-quality football picks, then build a measured shadow track record and prepare controlled publication without suspending the remaining company lanes.

## Permanent parallel lanes

1. First Real Pick: readiness, provider checks, Bet365 verified radar, proposal, committee, PENDING_HUMAN_REVIEW, Shadow Ledger, CLV and outcome tracking.
2. Football Knowledge Base: competitions, clubs, players, coaches, referees, stadiums, tactics, lineups, injuries and historical context.
3. Knowledge Library: lawful books, papers, datasets, encyclopedias, manuals, official documentation, summaries, audio rights and provenance.
4. BetPro University: validated learning units, department curricula, assessments and evidence of usable knowledge.
5. BetPro Intelligence Platform: internal AI assistants, retrieval, memory, agents, model routing, evaluations and specialist models.
6. System Doctor: synthetic checks, failure classification, bounded retries, safe cache rules, provider quarantine and incident evidence.
7. Marketing and Growth: positioning, editorial planning, X, Telegram readiness, analytics and funnel design under explicit publication controls.
8. Product and CEO Experience: protected interfaces for picks, library, audio, research and operational review.
9. Infrastructure and Security: Cloudflare, GitHub Actions, KV, secrets, auditability, reliability and cost control.
10. Bible and Memory: architecture, roadmap, decisions, risks, completed work and blockers synchronized with code.
11. Research Watch: daily discovery of lawful data, research, tools, APIs, methods and publications.
12. Compliance and Rights: licences, copyright, privacy, provenance, responsible betting and external-effect controls.

Additional lanes may be added, but none of these may disappear without a documented CEO decision.

## Own-AI direction

BetPro AI will build its own internal intelligence platform. The near-term objective is not to pretend to train a frontier model from scratch; it is to create an excellent governed company AI layer with specialist agents, retrieval, memory, evaluations, provider-neutral model routing and narrow domain models. Fine-tuning or proprietary training is considered only after curated data, measurable evaluations, compute and budget justify it.

The architecture source is `docs/ai/BETPRO_INTELLIGENCE_PLATFORM.md`.

Every employee and internal director must be able to submit improvement ideas or operational requests to the company AI. The AI converts valid requests into dependency-aware plans, executes only authorized tools, records evidence and pauses for approval before sensitive external effects. It may never bypass Bet365, evidence, committee, human review, payments controls or automatic-betting controls.

The Bible is a living, interactive company knowledge system. Answers must be grounded in versioned Bible sections and return citations. Material confirmed changes must update the Bible or this continuation handoff in the same PR whenever practical.

The protected CEO interface is `/live/bible-console`. It queries `/api/admin/bible/query` with `BETPRO_ADMIN_TOKEN`, reads only `betpro:bible:sections`, returns citations and performs no external effects. The console is read-only; Bible mutations remain governed and traceable.

## GitHub rules

- Inspect main, open PRs, CI, workflows and latest production artifacts before acting.
- Identify and fix the nearest pick blocker first.
- Continue non-conflicting permanent lanes in parallel.
- Use separate branches for independent lanes.
- Parallelize only when critical files do not overlap.
- Use focused PRs.
- Inspect CI and logs.
- Fix failures autonomously.
- Merge only with required checks green.
- Never claim unverified work.
- Update the Bible or handoff after material confirmed changes.

## Confirmed recent milestones

- PR 226: Bet365-first production watcher gate.
- PR 227: Bet365 blocker surfaced in watcher summary.
- PR 230: controlled X publishing restored.
- PR 231: actionable X publication diagnostics.
- PR 234: CEO-readable knowledge library foundation.
- PR 238: evidence-bound Brain Gateway contract.
- PR 239: canonical football knowledge entity registry.
- PR 240: controlled X and free Telegram publication after explicit human approval.
- PR 241: interactive Bible query and internal director request planning.
- PR 242: exact intelligence evidence blocker surfaced in the production watcher summary.
- PR 289: scheduled API-Football quota cooldown without weakening live-pick safety.
- PR 290: Shadow Ledger request fixed with required `observedAt`.
- PR 291: persisted first-pick candidate and immutable record exposed correctly in production watcher output.
- PR 305: professional Spanish private-pick narrative and reinforced high-odds evidence gate.
- PR 367: private Telegram human-review delivery restored for LIVE and prematch candidates while public publication remains disabled.
- PR 380: verified live knowledge evidence joins by exact fixture identity.
- PR 382: watcher prioritizes the matched Bet365 fixture market blocker over unrelated fixture blockers.
- PR 384: one bounded 90-second recheck is allowed only after a matched Bet365 fixture with no candidate and no rate-limit evidence.
- PR 386: successful statistics recovery no longer creates a false rate-limit classification for the bounded recheck.
- Live market opportunity ranking evaluates verified goals, corners, cards, shots and handicap candidates without defaulting to result markets. It remains Bet365-gated and human-review-only.
- Permanent Knowledge Watch created for daily lawful source discovery.

## First real shadow pick confirmed

The first real production-safe prematch candidate has been generated and persisted in the immutable Shadow Ledger.

- Event: Londrina vs Botafogo.
- Competition: Brazil Série B.
- Selection: Londrina match winner.
- Bet365 reference: 3.00.
- Best available market quote at observation: 3.25 Matchbook.
- Historical evidence: API-Football recent form and head-to-head.
- Sporting evidence: API-Football team form and fixture context.
- Market evidence: 17-bookmaker observable consensus with Bet365 verified.
- Committee: approved with no veto.
- Proposal state: `PENDING_HUMAN_REVIEW`.
- Shadow state: `SHADOW_PENDING_HUMAN_REVIEW`.
- Persisted: true.
- Immutable record ID: `83334ecd8da6252ae1df4fb1e91f09ca:match_winner:home:2026-07-17t23:44:45-272z`.
- External effects executed: false.
- Human approval remains required before any publication or downstream action.

This milestone proves the end-to-end real prematch path through Bet365 verification, evidence joining, committee approval, human-review state and Shadow Ledger persistence. It does not prove profitability or authorize publication.

## Current LIVE production evidence

- Run `29706405440` matched API-Football fixture `1519411` (Guayaquil City FC vs Manta FC) to Bet365 event `68687746`.
- Direct statistics recovery succeeded for the matched fixture.
- The matched fixture reached momentum score `62`, generated two live statistical signals and joined verified library evidence without blockers.
- The exact matched-fixture blocker was `LIVE_MARKET_SIGNAL_REQUIRED`: the Bet365 payload existed, but no supported, market-specific quote could be converted into a verified candidate.
- Run `29715884417` was healthy but contained zero API-Football live fixtures. Its previous summary incorrectly fell through to the global `LIVE_MARKET_QUOTES_REQUIRED` catalog blocker despite having no event to analyse.
- The watcher now classifies this zero-fixture state as `LIVE_FIXTURES_UNAVAILABLE`, preserving provider errors as higher-priority blockers and avoiding speculative market changes.
- No thresholds, Bet365 rules, evidence gates, committee rules, human review, dry-run or publication controls are changed.

## Current pick blocker observability

The production watcher must expose a single nearest blocker and preserve the underlying provider evidence. Intelligence evidence failures are summarized with requested, joined, failed and unique-fixture counts plus bounded API-Football error diagnostics. When the live provider responds successfully with zero fixtures, the nearest blocker is `LIVE_FIXTURES_UNAVAILABLE`, not a market blocker. This observability does not weaken any committee or evidence requirement; it exists so the next change targets the exact production failure rather than guessing.

## Immediate next work

1. Keep the first shadow pick in `PENDING_HUMAN_REVIEW`; do not auto-approve it.
2. Add or verify the protected human-review action and audit trail for accepting or rejecting the candidate.
3. Track closing odds, CLV and final outcome for the persisted record without altering the original observation.
4. Continue generating additional real candidates so the pipeline is repeatable rather than a one-off success.
5. Preserve LIVE priority and wait for a real API-Football ↔ Bet365 overlap; when matched, inspect exact market rows and supported market-family mapping before changing code.
6. Expand prematch and live market-family coverage only where exact Bet365 quotes and market-specific evidence exist.
7. Keep public Telegram, X, payments and automated betting disabled.
8. Seed and maintain `betpro:bible:sections` from approved versioned Bible content so the protected console is useful in production.
9. Continue the Knowledge Library, football registry, Brain Gateway evaluations, System Doctor, compliance and infrastructure lanes.
10. Synchronize every confirmed material change into the living Bible.

## New chat sentence

Continuamos BetPro AI desde docs/PROJECT_CONTINUATION_HANDOFF.md y docs/governance/PERMANENT_MULTILANE_CHARTER.md en alvarogavilan/betpro-ai. Actúa como CTO, conserva todos los carriles permanentes, da prioridad absoluta a los picks, revisa GitHub y continúa trabajando directamente sin reiniciar ni pedirme confirmación entre pasos.