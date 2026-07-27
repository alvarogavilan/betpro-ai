# BetPro AI — Football Intelligence Bible

## Canonical purpose

This directory is the canonical documentation root for the governed Football Intelligence Bible.

The Bible is the institutional knowledge and decision-intelligence foundation of BetPro AI. It defines football entities, evidence, tactical reasoning, market reasoning, committee semantics, human review, auditability, safety, recovery and controlled adoption.

It does **not** change production behaviour by itself.

## Three-layer architecture

### 1. Football Knowledge Core

Canonical football concepts and observations:

- competitions, seasons, fixtures, teams, coaches, players and referees;
- player roles, formations, phases, transitions and tactical patterns;
- match state, score state, territorial control, threat, openness and momentum;
- temporal validity, entity identity, provenance and source reliability.

### 2. Decision Intelligence

Governed reasoning and candidate preparation:

- evidence independence and contradiction handling;
- historical, sporting and market evidence;
- exact market identity and Bet365 reference;
- probability, Value, uncertainty and abstention;
- specialist agents, committee quorum, vetoes and explanations;
- Shadow Ledger and the human-review evidence packet.

### 3. Governance and Safety

Controls around every knowledge and decision artifact:

- versioning, compatibility and dependency management;
- dataset quality, evaluation, deterministic replay and drift;
- access control, audit, retention and chain of custody;
- incidents, quarantine, trusted restore and graded re-entry;
- promotion, rollback, retirement and human authorization.

## Canonical directory policy

New Bible artifacts must be added under this root.

Preferred structure:

```text
docs/football-intelligence-bible/
  README.md
  registry/
  schemas/
  core/
  decision-intelligence/
  governance/
  training/
  roadmap/
  contracts/
```

Existing artifacts under `docs/bible/` and `docs/football-intelligence/` are treated as **legacy source locations inside this PR** until a separate, reviewable migration maps every file into the canonical structure without losing history or creating duplicate authorities.

No new top-level Bible root may be introduced.

## Contract admission rules

Every new contract must:

1. have one stable canonical ID;
2. declare version, status, layer, owner and scope;
3. declare dependencies and any contract it supersedes;
4. use the canonical metadata schema;
5. preserve immutable BetPro AI gates;
6. state that documentation approval is not runtime approval;
7. be registered in the master registry;
8. pass JSON parsing and contract-lint validation;
9. avoid hidden Unicode control characters;
10. end with a newline.

## Immutable product rules

No Bible artifact may weaken or bypass:

- exact fixture identity;
- exact market identity;
- mandatory Bet365 verification where current policy requires it;
- quote freshness;
- maximum prematch window;
- required LIVE statistics;
- historical, sporting and market evidence;
- positive governed Value;
- committee quorum and vetoes;
- Shadow Ledger persistence;
- mandatory human review;
- prohibitions on automatic betting and automatic payments.

Human review may resolve a process by obtaining or verifying new evidence. It may not waive missing or ambiguous fixture identity, market identity, Bet365 verification, freshness or another immutable gate.

## Consolidation state

The current work is in **CONSOLIDATION_REQUIRED** state.

Until the registry and dependency graph cover the full corpus:

- existing contracts remain documentation-only;
- no artifact is assumed canonical merely because it is newer;
- overlapping contracts must be marked as canonical, extension, superseded or pending adjudication;
- new horizontal contract blocks should not be added unless they close a documented gap in the registry.

## Relationship with CEO HQ

The Bible is the governed knowledge and decision foundation. CEO HQ is a consumer-facing operational interface.

```text
Football Intelligence Bible
        ↓
validated technical adapters and APIs
        ↓
CEO HQ / operations views
```

CEO HQ must never treat documentation-only contracts as live production truth. It may display only data from implemented, authenticated and observable runtime sources.
