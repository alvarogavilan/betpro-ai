# BetPro AI — Intelligence Implementation Roadmap

## Purpose

This roadmap converts the Living Bible contracts into an ordered implementation programme without allowing a documentation PR to change production behaviour.

The current PR remains documentation-only. Every runtime stage below requires its own branch, tests, CI, review and production validation.

## Non-negotiable invariants

The roadmap does not alter these rules:

- Bet365 remains mandatory where current policy requires it.
- Prematch opportunities remain inside the current maximum 24-hour window.
- Required LIVE statistics remain mandatory.
- A sporting thesis remains mandatory.
- Committee vetoes remain real.
- Human review remains mandatory.
- Shadow Ledger remains mandatory.
- Telegram, X, payments and automated betting remain governed by independent disable flags.
- No stage may improve coverage by silently weakening safety.

## Stage 0 — Documentation and contracts

**Current stage.**

Deliverables:

- evidence vocabulary;
- match-state and momentum contracts;
- committee reasoning contract;
- training and adversarial cases;
- provenance, calibration, retrieval and error-learning rules;
- human review packet;
- persistence and delivery truth model;
- entity resolution and temporal knowledge contracts;
- evidence independence and conflict adjudication;
- schema evolution and compatibility;
- decision trace and reasoning drift governance;
- tactical phase segmentation and multi-agent disagreement;
- false-consensus detection and metamorphic reasoning tests;
- partial-data stability and incident-recovery validation;
- controlled policy changes and governed re-entry after drift;
- reasoning regression suites and safety-case assembly.

Exit criteria:

- contracts are internally consistent;
- no runtime files changed;
- branch is current with `main`;
- PR is reviewed and CI is green when Actions are available.

## Stage 1 — Offline validators

Build schema validators that read fixture JSON and return diagnostics only.

Candidates:

1. evidence provenance validator;
2. market identity validator;
3. match-state packet validator;
4. committee reasoning packet validator;
5. human-review completeness validator;
6. delivery receipt truth validator;
7. football entity-resolution validator;
8. evidence independence graph validator;
9. temporal leakage validator;
10. schema compatibility validator;
11. false-consensus validator;
12. partial-data stability validator;
13. policy-change manifest validator;
14. safety-case completeness validator.

Restrictions:

- no network calls;
- no production imports;
- no decision changes;
- no side effects;
- deterministic fixtures and tests only.

Exit criteria:

- positive, negative and adversarial fixtures;
- clear reason codes;
- full test discovery through `npm test`;
- no regression in existing CI.

## Stage 2 — Shadow adapters

Attach validators to copied production payloads without influencing outcomes.

Outputs:

- validation result;
- missing fields;
- stale evidence;
- identity ambiguity;
- duplicated evidence groups;
- unresolved red-team challenges;
- human-review packet readiness;
- knowledge conflicts;
- incompatible schema versions;
- incomplete decision traces;
- false-consensus risk;
- partial-data instability;
- safety-case gaps.

Restrictions:

- compare-only;
- existing decision remains source of truth;
- no threshold changes;
- no candidate suppression or promotion.

Exit criteria:

- representative production artifacts evaluated;
- zero runtime decisions changed;
- diagnostics are persisted safely;
- failure modes are observable.

## Stage 3 — Committee explanation enrichment

Enrich existing committee output with structured explanations while preserving its verdict.

Required fields:

- supporting and contradicting evidence;
- vetoes;
- uncertainties;
- falsifier;
- evidence still required;
- confidence before and after red-team review;
- material specialist disagreement;
- counterfactual explanation;
- bias checks;
- trace links;
- independence-adjusted consensus;
- unresolved hazards.

Exit criteria:

- identical accept/reject/abstain result before and after enrichment;
- no missing legacy reason codes;
- human-readable and machine-readable views agree.

## Stage 4 — Human review packet

Generate the governed packet for candidates already independently eligible for human review.

The packet must not create eligibility. It only represents an eligibility decision produced by the existing pipeline.

Exit criteria:

- exact fixture and market identity;
- Bet365 reference present;
- complete evidence and Value sections;
- committee result and vetoes visible;
- Shadow Ledger persistence visible;
- delivery state represented truthfully;
- missing fields prevent a false `ready` representation;
- safety case has no unresolved critical hazards.

## Stage 5 — Calibration, abstention and drift measurement

Measure confidence and reasoning quality without changing thresholds.

Required reports:

- Brier score and log loss;
- reliability buckets;
- coverage and abstention;
- critical false approvals;
- identity errors;
- stale-evidence approvals;
- contradiction-disclosure rate;
- evidence-independence violations;
- provider-conflict handling;
- veto-respect rate;
- false-consensus incidence;
- metamorphic-test stability;
- partial-data abstention quality;
- slices by market, competition, provider and prematch/LIVE.

Exit criteria:

- out-of-sample evaluation;
- predefined minimum sample;
- no retrospective relabelling;
- report stored with dataset and code versions;
- critical drift causes safe suspension rather than weaker gates.

## Stage 6 — Governed retrieval pilot

Index approved Bible content for offline retrieval.

Restrictions:

- allowlisted repository paths only;
- approved versions only;
- citations required;
- retrieved text is advisory;
- no runtime decision integration;
- prompt-injection and supersession tests mandatory.

Exit criteria:

- benchmark precision and recall;
- correct abstention;
- correct source citations;
- revoked or superseded content excluded.

## Stage 7 — Knowledge graph shadow build

Create nodes and relationships from governed records.

Initial graph scope:

- fixtures;
- teams;
- players and functional roles;
- competitions;
- evidence and dependency edges;
- tactical phases and transitions;
- markets;
- theses;
- committee decisions and dissent;
- risks;
- errors;
- delivery receipts.

Restrictions:

- graph is observational only;
- every edge retains provenance;
- no inferred edge may become a hard fact without validation;
- material conflicts remain visible;
- bitemporal truth is preserved.

Exit criteria:

- deterministic rebuild;
- orphan and conflict reports;
- versioned migrations;
- safe rollback.

## Stage 8 — Limited shadow reasoning

Run match-state, momentum, tactical phase, transition, disagreement and red-team reasoning beside the existing pipeline.

Measure:

- agreement with the existing committee;
- additional abstentions;
- contradictory evidence found;
- identity and freshness failures caught;
- false confidence avoided;
- bias checks triggered;
- trace completeness;
- false-consensus detection;
- metamorphic stability;
- partial-data behaviour;
- latency and cost.

No production decision changes are permitted in this stage.

## Stage 9 — One isolated governed adoption

Only after all previous stages succeed, select one narrow, reversible improvement.

Examples:

- reject an objectively incomplete human-review packet;
- prevent confirmed-delivery status without provider receipt;
- expose unresolved identity ambiguity;
- preserve structured committee explanations;
- prevent duplicated evidence from appearing independent;
- preserve a material specialist veto or dissent.

Forbidden first adoptions:

- changing Value thresholds;
- relaxing bookmaker requirements;
- replacing the existing committee;
- automatically publishing;
- automatically betting;
- broad multi-signal scoring changes.

## PR discipline

Each implementation PR must contain:

1. one narrow objective;
2. affected invariant analysis;
3. positive and negative tests;
4. adversarial regression case;
5. before/after behaviour;
6. observability plan;
7. rollback plan;
8. updated documentation;
9. green CI on the exact commit;
10. production evidence when applicable;
11. policy-change manifest when any governed rule changes;
12. safety case for any promotion beyond shadow.

## Priority relative to the first real candidate

The immediate production objective remains the first genuine `PENDING_HUMAN_REVIEW` candidate.

Therefore:

- technical blockers on that path take priority;
- this intelligence programme proceeds in parallel only where it does not delay or conflict with the production lane;
- no speculative runtime module should be introduced merely because a contract now exists;
- the nearest real blocker must always be addressed first.
