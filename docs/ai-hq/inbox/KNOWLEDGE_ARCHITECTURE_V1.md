# AI Handoff

## Metadata

- Task ID: `KNOWLEDGE_ARCHITECTURE_V1`
- Date: 2026-07-26
- Requested by: Álvaro / ChatGPT CTO
- Assigned role: `KNOWLEDGE_DIRECTOR`
- Priority: `NORMAL`
- Status: `IN_PROGRESS`

## Objective

Design the complete empty architecture of the BetPro AI football Knowledge Engine before generating bulk content.

## Why this matters

A stable information architecture prevents duplicated or incompatible schemas and creates a reviewable path for knowledge that can later improve sporting, historical and market evidence.

## Allowed scope

- Markdown architecture proposal.
- Folder map.
- Entity catalog.
- Relationships between entities.
- JSON schema roadmap.
- PR decomposition plan.

## Explicitly out of scope

- No production code.
- No provider changes.
- No pipeline decision logic.
- No thresholds.
- No Bet365 changes.
- No committee-rule changes.
- No Telegram, X, payments or automatic betting changes.
- No real credentials.
- No mass-generated football data yet.

## Required architecture coverage

Competitions, seasons, teams, players, coaches, referees, stadiums, lineups, injuries, suspensions, transfers, tactical styles, formations, historical/live/advanced statistics, xG, xA, PPDA, possession, pressing, set pieces, trends, H2H, weather, travel, fatigue, betting markets, odds movements, bookmakers, historical/sporting/market evidence, AI explanation templates, glossary, confidence, data quality, versioning, references, source APIs and entity relationships.

## Format rules

- Markdown for human-readable knowledge and documentation.
- JSON schemas for machine-consumable entities.
- Every structured object must plan for schema version, timestamps, source, provenance, confidence and validation status.

## Deliverable

One architecture document and a sequence of small proposed PRs. The first proposed PR must be skeleton-only and must not create empty folders unless each folder contains a useful README explaining purpose, boundaries and future schema ownership.

## Acceptance criteria

- [ ] Architecture is extensible without breaking compatibility.
- [ ] Human and machine-readable layers are separated clearly.
- [ ] Entity relationships are explicit.
- [ ] Provenance and data-quality rules are first-class.
- [ ] PRs are small and independently reviewable.
- [ ] Critical pick logic remains untouched.
- [ ] CTO review required before integration.
