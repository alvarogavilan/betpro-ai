# BetPro AI — Learning and Promotion Governance

## Purpose

This document governs how new football knowledge, signals, prompts, models and reasoning policies move from research into production. It does not authorize any runtime change by itself.

## Immutable separation

Research artifacts, training cases and taxonomies are **non-executable** until a separate implementation PR proves compatibility with the current governed pipeline.

No research result may weaken:

- mandatory Bet365 verification;
- exact fixture and market identity;
- quote freshness;
- historical, sporting and market evidence;
- Value and risk controls;
- committee vetoes;
- Shadow Ledger;
- human review;
- prohibition of automatic betting and payments.

## Lifecycle

### 1. Proposal

Every new signal or reasoning rule needs:

- stable identifier;
- operational definition;
- observable inputs;
- source and provenance;
- expected benefit;
- known confounders;
- explicit falsifier;
- expiration or revalidation policy.

### 2. Research validation

The proposal is tested against:

- positive cases;
- negative cases;
- abstention cases;
- contradictory evidence;
- provider conflict;
- stale-data scenarios;
- score effects;
- market-identity traps;
- adversarial red-team challenges.

A result is invalid when it improves acceptance by suppressing necessary abstentions.

### 3. Shadow-only implementation

A separate code PR may calculate the feature in shadow mode. It must not influence eligibility, probability, Value, committee outcome or publication.

Shadow output must include:

- input references;
- calculation trace;
- confidence;
- missing data;
- contradictions;
- expected decision impact;
- actual decision without the feature.

### 4. Retrospective evaluation

Evaluation must distinguish:

- decision quality;
- calibration;
- data integrity;
- execution price;
- ordinary outcome variance.

Winning outcomes do not validate bad reasoning. Losing outcomes do not invalidate sound calibrated reasoning.

### 5. Governed promotion

Promotion requires all of the following:

1. a focused implementation PR;
2. unit and regression tests;
3. critical abstention tests;
4. exact-head green CI;
5. no unresolved red-team veto;
6. documented rollback;
7. production observation after merge;
8. no deterioration in safety gates.

### 6. Rollback and suspension

The feature must be disabled or reverted when:

- calibration deteriorates materially;
- missing data is interpreted as favorable evidence;
- provider disagreements are hidden;
- exact market identity is lost;
- false approvals increase;
- confidence rises without independent evidence;
- production cannot explain the feature output.

## Change control

Every knowledge artifact uses semantic versioning. Breaking meaning changes require a new major version. Historical versions remain available so past decisions can be reconstructed.

## Ownership

- Evidence Curator owns provenance and freshness.
- Domain analysts own definitions and counterexamples.
- Red-Team Prosecutor owns adversarial challenges.
- Risk Officer owns safety impact.
- Committee owns final reasoning policy.
- Human reviewer remains the final required authority.

## Forbidden shortcuts

- Backfilling evidence after seeing the result.
- Optimizing on realized wins alone.
- Selecting only favorable providers or time windows.
- Treating correlation as causation.
- Treating a model score as evidence.
- Promoting a feature because it creates more picks.
- Merging without reproducible tests and current CI.
