# BetPro AI — Football Intelligence Bible

## Canonical purpose

This directory is the canonical documentation root for the governed Football Intelligence Bible.

The Bible is the institutional knowledge and decision-intelligence foundation of BetPro AI. It defines football entities, evidence, tactical reasoning, market reasoning, committee semantics, human review, auditability, safety, recovery and controlled adoption.

It does **not** change production behaviour by itself.

## Authority model

The master registry is the only authority for identity, canonical status, version, family and relationships:

```text
docs/football-intelligence-bible/registry/master-registry.v1.json
```

Files are not authoritative merely because they are newer, deeper in the directory tree or named similarly to another contract.

Consumers must resolve artifacts in this order:

1. canonical ID;
2. registered version;
3. registry status;
4. family and relationship;
5. canonical path;
6. validity and access rules.

Legacy paths are aliases or source material. They are never independent authorities.

## Three-layer architecture

### 1. Football Knowledge Core

Canonical football concepts and observations:

- competitions, seasons, fixtures, teams, coaches, players and referees;
- player roles, formations, phases, transitions and tactical patterns;
- match state, score state, territorial control, threat, openness and momentum;
- temporal validity, entity identity, provenance and source reliability.

This layer describes football knowledge. It does not approve picks or issue committee verdicts.

### 2. Decision Intelligence

Governed reasoning and candidate preparation:

- evidence independence and contradiction handling;
- historical, sporting and market evidence;
- exact market identity and Bet365 reference;
- probability, Value, uncertainty and abstention;
- specialist agents, committee quorum, vetoes and explanations;
- Shadow Ledger and the human-review evidence packet.

This layer structures decisions. It cannot waive immutable product gates.

### 3. Governance and Safety

Controls around every knowledge and decision artifact:

- versioning, compatibility and dependency management;
- dataset quality, evaluation, deterministic replay and drift;
- access control, audit, retention and chain of custody;
- incidents, quarantine, trusted restore and graded re-entry;
- promotion, rollback, retirement and human authorization.

This layer governs documentation and future adoption. It does not grant runtime authority.

## Canonical structure

```text
docs/football-intelligence-bible/
  README.md
  registry/
    master-registry.v1.json
    architecture-map.v1.json
  schemas/
    contract-metadata-schema.v1.json
  core/
  decision-intelligence/
  governance/
  training/
  roadmap/
  contracts/
```

The empty target directories represent the future canonical layout. Existing artifacts are migrated only after identity, family, dependency and overlap adjudication.

## Legacy-root policy

Existing artifacts under `docs/bible/` and `docs/football-intelligence/` are legacy sources inside this PR.

Until migration is complete:

- no new top-level artifacts may be added to either legacy root;
- no bulk move may occur before overlap adjudication;
- no duplicate contract becomes canonical by filename or recency;
- no artifact may be deleted without a supersession or retirement record;
- consumers must not read legacy roots directly as authoritative corpora.

No new Bible root may be introduced.

## Stable identity and relationships

Canonical IDs use these namespaces:

- `betpro.football.*` — Football Knowledge Core;
- `betpro.decision.*` — Decision Intelligence;
- `betpro.governance.*` — Governance and Safety.

The registered relationship vocabulary is:

- `DEPENDS_ON`;
- `EXTENDS`;
- `IMPLEMENTS_SCHEMA`;
- `SUPERSEDES`;
- `CONFLICTS_WITH`;
- `PRODUCES`;
- `CONSUMES`;
- `VALIDATES`;
- `GOVERNS`.

Knowledge Graph nodes use `canonicalId@version`. Edges use only registered relationship types.

## Contract admission rules

Every admitted contract must:

1. have one stable canonical ID;
2. declare version, status, layer, artifact kind, owner and scope;
3. declare dependencies, relationships and anything it supersedes;
4. use the canonical metadata schema;
5. preserve immutable BetPro AI gates;
6. state that documentation approval is not runtime approval;
7. be registered in the master registry;
8. pass JSON parsing, reference and contract-lint validation;
9. avoid hidden Unicode control characters;
10. end with a newline.

New horizontal contract families are frozen while the corpus remains in `CONSOLIDATION_REQUIRED` state. A new artifact is allowed only when it closes a structural registry gap and is registered in the same change.

## Consumer rules

### CEO HQ

May use the Bible for labels, semantics, governance explanations and version references. It may display operational truth only from implemented and observable runtime sources.

### AI agents and RAG

Must retrieve canonical, non-revoked artifacts through the registry and expose canonical ID, version, validity and provenance in derived outputs.

### Committee

May consume registered evidence and explanation contracts. It retains real quorum and veto semantics; documentation cannot override a veto.

### APIs and Knowledge Graph

Technical adoption requires a separate implementation PR, explicit schema binding, deterministic tests, exact-head green CI, shadow validation and human authorization.

### Shadow Ledger

May reference canonical versions and immutable decision snapshots. The Bible cannot modify persistence, settlement or decision truth.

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

Required order:

1. complete file inventory;
2. assign canonical IDs;
3. classify artifact kind, layer and family;
4. declare dependencies and relationships;
5. adjudicate duplicates, extensions and supersessions;
6. validate references and immutable-gate consistency;
7. assign ownership and validity;
8. move or retire artifacts;
9. publish a navigable canonical index.

Until these gates pass:

- no legacy artifact is assumed canonical merely because it is newer;
- overlapping contracts remain pending adjudication;
- new contract blocks remain frozen;
- documentation remains offline and non-authoritative for runtime behaviour.

## Relationship with CEO HQ

```text
Football Intelligence Bible registry
        ↓
validated technical adapters and APIs
        ↓
CEO HQ / agents / committee / RAG / Knowledge Graph
```

CEO HQ must never treat documentation-only contracts as live production truth.
