# BetPro AI — Knowledge Graph and Agent Architecture

Version: 1.0
Status: governed design contract
Scope: documentation and machine-readable planning only

## Purpose

This document defines how football knowledge, evidence, market context and committee reasoning may be represented without changing current production behaviour.

The design is intentionally conservative:

- no signal may bypass Bet365, freshness, exact market identity, Value, evidence or committee gates;
- no agent may approve a candidate independently;
- no narrative claim is valid without source, timestamp and confidence;
- uncertain or contradictory evidence must reduce confidence or force abstention;
- future runtime adoption requires a separate PR, tests, CI and production validation.

## Knowledge graph

The graph separates facts, observations, interpretations and decisions.

### Core node types

- `competition`
- `season`
- `fixture`
- `team`
- `coach`
- `player`
- `referee`
- `venue`
- `formation`
- `playing_style`
- `match_state`
- `signal`
- `evidence_record`
- `market`
- `quote`
- `thesis`
- `risk`
- `committee_opinion`
- `decision`
- `outcome`
- `error_record`

### Mandatory provenance fields

Every factual or observational node must retain:

- `source_id`
- `source_type`
- `observed_at`
- `ingested_at`
- `fixture_id` where applicable
- `entity_id`
- `confidence`
- `freshness_status`
- `verification_status`

### Required relation families

- `PARTICIPATES_IN`
- `COACHED_BY`
- `PLAYS_AT`
- `USES_FORMATION`
- `EXHIBITS_STYLE`
- `GENERATES_SIGNAL`
- `SUPPORTED_BY`
- `CONTRADICTED_BY`
- `INVALIDATED_BY`
- `APPLIES_TO_MARKET`
- `QUOTED_BY`
- `PROPOSES_THESIS`
- `CARRIES_RISK`
- `REVIEWED_BY`
- `RESULTED_IN`
- `FAILED_BECAUSE`

## Match-state model

A fixture may have multiple simultaneous state dimensions:

- territorial control;
- threat generation;
- transition volatility;
- pressing effectiveness;
- defensive stability;
- set-piece pressure;
- disciplinary constraint;
- score-driven urgency;
- physical decline;
- market movement context.

These dimensions must not be collapsed into one opaque momentum score before preserving their independent evidence.

## Agent architecture

The target architecture is a committee of bounded specialists. Initially they may execute inside one process, but their contracts remain separate.

### 1. Evidence Curator

Responsibilities:

- normalize observations;
- attach provenance;
- reject stale or ambiguous records;
- prevent duplicate evidence.

May not:

- infer Value;
- recommend a market;
- approve a candidate.

### 2. Tactical Analyst

Responsibilities:

- interpret formations, space, pressure, transitions and match-state changes;
- produce falsifiable tactical claims;
- identify tactical invalidators.

Required output:

- claim;
- supporting evidence IDs;
- contradictory evidence IDs;
- confidence;
- expiry condition.

### 3. Statistical Analyst

Responsibilities:

- evaluate historical and current quantitative evidence;
- detect sample-size limitations;
- report uncertainty and calibration constraints.

May not convert descriptive statistics directly into a pick.

### 4. Market Analyst

Responsibilities:

- verify exact market identity;
- distinguish movement from stale quotation;
- compare Bet365 with governed peers;
- identify whether the market already reflects the thesis.

Bet365 remains mandatory under existing production rules.

### 5. Risk Officer

Responsibilities:

- enumerate downside scenarios;
- inspect correlation and hidden concentration;
- veto weak evidence, ambiguous identity or excessive uncertainty;
- prefer abstention over forced activity.

### 6. Red-Team Prosecutor

Responsibilities:

- try to disprove the thesis;
- search for alternative explanations;
- identify double counting;
- detect score effects, narrative bias and provider selection bias.

A thesis that has not survived red-team review is incomplete.

### 7. Committee Synthesizer

Responsibilities:

- combine specialist outputs without erasing disagreement;
- produce structured approval or rejection reasons;
- preserve vetoes;
- explain what evidence would change the decision.

May not bypass any immutable gate.

### 8. Human Review Presenter

Responsibilities:

- generate a concise, attributable review packet;
- expose thesis, evidence, risks, price, alternatives and committee disagreement;
- never claim Telegram delivery without real `messageId` and `chatId`.

## Structured committee reasoning

Every committee decision should be representable with:

- `decision_status`
- `primary_reason_code`
- `secondary_reason_codes`
- `supporting_evidence_ids`
- `contradictory_evidence_ids`
- `vetoes`
- `uncertainties`
- `required_new_evidence`
- `confidence_before_red_team`
- `confidence_after_red_team`
- `human_explanation`

Allowed high-level statuses:

- `REJECTED`
- `DEFERRED_NEEDS_EVIDENCE`
- `COMMITTEE_APPROVED`
- `SHADOW_PENDING_HUMAN_REVIEW`
- `PENDING_HUMAN_REVIEW`

The design does not introduce a new production status and must map only to statuses already governed by the runtime.

## Error-learning loop

Outcomes must never retroactively rewrite evidence. Instead, append an `error_record` with one or more causes:

- data quality;
- fixture identity;
- market identity;
- stale quote;
- tactical interpretation;
- statistical calibration;
- market already efficient;
- omitted contradiction;
- committee process;
- human execution;
- random outcome without demonstrated process failure.

A losing result is not automatically a model error. A winning result is not proof of a sound process.

## Adoption gates

No part of this design may enter runtime until all of the following exist:

1. explicit mapping to current repository modules;
2. schema validation;
3. deterministic unit tests;
4. regression tests for immutable gates;
5. red-team abstention cases;
6. exact-head green CI;
7. production observer evidence;
8. handoff update based on verified code and production truth.
