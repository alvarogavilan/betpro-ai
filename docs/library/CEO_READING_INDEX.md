# BetPro AI — CEO Reading Index

Updated: 2026-07-18
Status: living index
Audience: CEO, CTO, directors and internal AI agents

## Purpose

This page is the human-readable entrance to BetPro AI's living Bible and training library. It must remain concise, navigable and synchronized with confirmed repository state. It does not replace source documents; it points to them and explains what each one is for.

## Start here

1. `docs/PROJECT_CONTINUATION_HANDOFF.md` — current company state, immutable rules, confirmed milestones, blockers and immediate work.
2. `docs/governance/PERMANENT_MULTILANE_CHARTER.md` — permanent company lanes and rules preventing one workstream from silently replacing another.
3. `docs/ai/BETPRO_INTELLIGENCE_PLATFORM.md` — governed internal-AI architecture, retrieval, memory, agents, evaluations and model-routing direction.
4. `docs/operations/CURRENT_PRODUCTION_BLOCKER.md` — current nearest production blocker and evidence needed before changing code.
5. `/live/bible-console` — protected read-only CEO interface backed by approved Bible sections and citations.

## Operational Bible

The Operational Bible must answer, with repository-grounded evidence:

- What is BetPro AI trying to achieve now?
- Which rules are immutable?
- What has been completed and verified?
- What is blocked, why, and by which provider or dependency?
- Which PR, run, artifact or document proves each material claim?
- What is the next smallest safe action?

Material changes should update the relevant source document in the same PR whenever practical. The Bible must never claim a deployment, candidate, pick, outcome or integration that has not been verified.

## Training library

The library is organized by learning purpose rather than by file type.

### 1. Football and match analysis

Scope: tactical structures, team styles, lineups, injuries, schedules, referees, stadium context, competition rules, historical form and match-state interpretation.

Required metadata for every source:

- title and author or issuing body;
- publication date or edition;
- source type;
- licence or lawful-use basis;
- provenance URL or repository reference;
- topics and competitions covered;
- reliability and freshness notes;
- approved summary or extracted learning units;
- review status.

### 2. Betting markets and pricing

Scope: implied probability, margin removal, fair odds, expected value, calibration, closing-line value, liquidity, market comparison, bookmaker-specific availability and Bet365 verification.

No learning source may be used to weaken the production requirements for Bet365, evidence, committee review or human approval.

### 3. Statistics and modelling

Scope: probability, uncertainty, sampling, calibration, backtesting, leakage prevention, drift, evaluation design, causal caution and reproducible experimentation.

### 4. Product, operations and reliability

Scope: Cloudflare, GitHub Actions, observability, incident response, safe retries, caching, secrets, cost control, audit trails and human-review workflows.

### 5. AI engineering

Scope: retrieval, embeddings, memory, agents, tool authorization, evaluations, prompt governance, model routing, narrow specialist models and provenance-grounded answers.

### 6. Compliance and responsible operation

Scope: copyright, licences, privacy, security, responsible betting, publication controls, payments controls and external-effect approvals.

## Book and source lifecycle

Every proposed book, paper, manual, dataset or official document moves through these states:

1. `DISCOVERED` — found but not reviewed.
2. `RIGHTS_CHECKED` — lawful-use basis recorded.
3. `CURATED` — relevant sections and metadata selected.
4. `SUMMARIZED` — an original BetPro summary exists; no unlawful reproduction.
5. `VALIDATED` — reviewed for factual quality and operational usefulness.
6. `INDEXED` — available to approved retrieval with provenance.
7. `TEACHING_READY` — converted into BetPro University learning units and assessments.
8. `RETIRED` — obsolete, superseded or no longer lawful/useful.

Raw copyrighted books must not be copied into the repository without an explicit lawful basis. Prefer official documentation, open-access papers, public-domain works, licensed datasets and original summaries.

## CEO consultation format

When the CEO asks the Bible or library a question, the answer should include:

- direct answer;
- current status;
- source citations;
- confidence or missing evidence;
- next action when applicable.

Example questions:

- What is blocking the next real live candidate?
- Which exact safeguards remain active?
- What did the latest watcher prove?
- Which books or papers teach probability calibration?
- Which sources are validated and available to BetPro University?
- What changed in the company architecture this week?

## Current verified company snapshot

- First production-safe prematch candidate reached `PENDING_HUMAN_REVIEW` and was persisted in the immutable Shadow Ledger.
- PR #342 added quantified evidence requirements for the winning prematch market and discarded alternatives; CI run #657 passed and the PR was merged on 2026-07-18.
- The current live watcher can match Bet365 events, but the latest recorded run remains blocked by missing live statistics and bounded provider rate-limit failures.
- Dry-run, human review, Bet365 verification and all external-effect controls remain mandatory.

## Maintenance rule

This index is a map, not a dumping ground. Keep entries short, link to authoritative documents, record provenance, and move detailed material into dedicated versioned files. Any future web or UI library view should derive from the same approved registry rather than maintaining a separate untraceable catalogue.
