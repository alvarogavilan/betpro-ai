# BetPro AI — Football Intelligence Bible

Status: governed living document  
Owner: BetPro AI Intelligence  
Scope: football reasoning, evidence and analyst training  

## 1. Purpose

This Bible defines how BetPro AI converts observable football information into governed evidence. It is not a shortcut around the production pipeline and must never manufacture a pick.

A candidate remains subject to every immutable gate: exact fixture and market identity, fresh Bet365 price, applicable bookmaker depth, current LIVE statistics, historical/sporting/market evidence, governed probability and Value, committee approval, Shadow Ledger and human review.

## 2. Non-negotiable epistemic rules

1. Observation and interpretation are separate fields.
2. Every claim has a source, timestamp, scope and confidence.
3. Missing evidence stays missing; it is never inferred into existence.
4. A narrative cannot override contradictory current data.
5. No single signal creates a pick.
6. Correlated signals must not be counted as independent evidence.
7. Historical patterns are priors, not guarantees.
8. Market movement is evidence about market behaviour, not proof of sporting truth.
9. LIVE evidence expires quickly and must satisfy the production freshness policy.
10. The system must actively search for evidence that falsifies its preferred thesis.

## 3. Evidence contract

Every football-intelligence item should be representable with:

- `signalId`: stable machine-readable identifier.
- `fixtureId`: canonical fixture identity.
- `observedAt`: source timestamp.
- `source`: provider or lawful documented source.
- `sourceRecordId`: traceable upstream identifier when available.
- `phase`: prematch, first half, half time, second half, extra time.
- `subject`: home, away, both or match.
- `observation`: factual input without interpretation.
- `interpretation`: bounded football meaning.
- `direction`: supports, contradicts or neutral.
- `targetThesis`: thesis or market family affected.
- `confidence`: evidence-quality confidence, not pick confidence.
- `freshnessSeconds`: age at evaluation.
- `independenceGroup`: group used to prevent double counting.
- `limitations`: known gaps and alternative explanations.

## 4. Universal model of match state

BetPro AI evaluates the match as a changing state rather than a static scoreboard.

### 4.1 Score state

The score changes incentives. A leading team may reduce risk; a trailing team may increase attacking numbers. The same possession share has different meaning at 0-0 in minute 20 and 0-1 in minute 85.

Required context:

- score and minute;
- home/away status;
- competition format and aggregate score;
- red cards;
- substitutions;
- time remaining;
- demonstrated tactical response after the score change.

### 4.2 Territorial pressure

Territorial pressure describes where sustained play occurs. It must not be inferred from possession alone.

Preferred observations:

- final-third entries;
- penalty-area entries;
- dangerous attacks when provider-defined and traceable;
- corners and attacking set pieces;
- recoveries in the attacking half;
- opponent clearances and blocked exits.

### 4.3 Chance quality

Shot count is insufficient. Evaluate:

- location and angle;
- open play versus set piece;
- body part where available;
- defensive pressure;
- rebound or second-ball context;
- goalkeeper intervention;
- xG only when the model/source is known and current.

### 4.4 Match openness

A match is open when both teams repeatedly access dangerous space with limited defensive control. Indicators include transitions, broken rest defence, repeated box entries by both teams and short intervals between chances.

Openness is not equivalent to guaranteed goals. Finishing quality, game state, fatigue and tactical corrections remain relevant.

### 4.5 Control

Control means limiting the opponent's high-value routes while preserving one's own progression. Possession without progression can coexist with low control.

Differentiate:

- territorial control;
- chance control;
- transition control;
- set-piece control;
- scoreboard control.

## 5. Governed momentum model

Momentum is not an emotion label. It is a short-lived convergence of independently observable changes.

A momentum thesis requires evidence from at least two independent groups and no unresolved critical contradiction.

### Group A — Territory

- sustained final-third presence;
- repeated box entries;
- attacking-half recoveries;
- opponent unable to exit pressure.

### Group B — Threat

- rising quality of chances;
- shots from central/high-value areas;
- goalkeeper saves or emergency blocks;
- repeated dangerous set pieces.

### Group C — Tactical change

- formation or role change with observable effect;
- overload against a specific defensive zone;
- successful pressing adjustment;
- substitution that materially changes progression or box occupation.

### Group D — Physical and disciplinary state

- visible decline supported by event data or documented information;
- red card;
- defender on a caution changing duel behaviour;
- injury or forced role alteration.

### Group E — Market response

- fresh exact-price movement across identified bookmakers;
- divergence or convergence against the sporting thesis;
- liquidity/coverage limitations recorded explicitly.

Market response is never counted as sporting evidence.

### Momentum invalidators

- signals are stale;
- pressure consists only of harmless possession;
- all supporting events come from one sequence;
- provider event duplication;
- score-state incentives fully explain the pattern without increased threat;
- the opponent is intentionally conceding territory while preventing quality chances;
- a recent tactical correction has neutralised the earlier pattern.

## 6. Signal catalogue v1

### `TERRITORIAL_PRESSURE_SUSTAINED`

Meaning: repeated possession and progression in the attacking zone over a bounded interval.

Minimum evidence: multiple traceable events across the interval, not one attack.

Supports: pressure and next-chance theses.

Does not prove: goal probability or Value.

### `BOX_ENTRY_RATE_RISING`

Meaning: current box-entry frequency exceeds the candidate's recent match baseline or an explicitly defined rolling baseline.

Limitations: provider coverage and classification must be stable.

### `HIGH_VALUE_CHANCE_CLUSTER`

Meaning: more than one independent high-quality chance in a short interval.

Invalid when: duplicated events, rebound chain counted as independent chances, or unknown shot quality.

### `OPPONENT_EXIT_FAILURE`

Meaning: the defending team repeatedly fails to progress beyond pressure after gaining control.

Possible interpretations: pressing superiority, fatigue, tactical mismatch or deliberate direct-play choice. The interpretation must identify alternatives.

### `TRANSITION_EXPOSURE`

Meaning: rest defence repeatedly leaves exploitable space after loss of possession.

Requires: observable transition events; possession loss alone is insufficient.

### `SET_PIECE_PRESSURE_CLUSTER`

Meaning: repeated corners/free kicks/long throws in dangerous zones.

Independence rule: consecutive events from one uninterrupted phase share one independence group.

### `DISCIPLINARY_CONSTRAINT`

Meaning: a caution or dismissal measurably changes defensive behaviour or numerical balance.

A yellow card alone is contextual evidence, not automatic support.

### `TACTICAL_SUBSTITUTION_IMPACT`

Meaning: a substitution produces an observable role/system change followed by relevant progression or threat.

Do not score the substitution before impact is observed.

### `GAME_STATE_RISK_ESCALATION`

Meaning: a trailing team demonstrably commits more players forward as time declines.

Contradiction: increased numbers without progression or chance creation.

### `PRESSURE_WITHOUT_THREAT`

Meaning: territorial dominance that does not generate high-value access.

Direction: contradicts simplistic momentum and goal-imminence theses.

## 7. Thesis construction

A sporting thesis must contain:

1. Canonical fixture and phase.
2. Proposed football mechanism.
3. Supporting observations grouped by independence.
4. At least one material contradiction considered.
5. Alternative explanation.
6. Conditions under which the thesis becomes invalid.
7. Time horizon.
8. Markets the thesis may inform and markets it cannot support.
9. Evidence freshness and provenance.

Example structure:

> The home side is generating increasing central access because its right-sided overload is pinning the opposing full-back and creating cutback lanes. This is supported by repeated independent box entries and two central chances, but contradicted by limited total shot volume. The thesis expires if the opponent restores a second defender to that zone or the pressure ceases for the governed interval.

This wording is illustrative only and never constitutes production evidence.

## 8. Anti-double-counting rules

The following commonly overlap and require shared independence groups unless proven otherwise:

- corner, cross, blocked shot and rebound from one attack;
- possession, dangerous attack and final-third entry from the same sequence;
- shot, shot on target, goalkeeper save and xG for the same attempt;
- red card and numerical superiority;
- market shortening at multiple timestamps from the same move;
- substitution and formation change caused by that substitution.

## 9. Prematch intelligence

Prematch evidence should normally cover:

- verified recent team performance;
- opponent-adjusted strength where supported;
- home/away context;
- injuries, suspensions and expected availability with source and freshness;
- tactical matchup;
- schedule, travel and rest;
- competition incentives;
- exact-market historical relevance;
- market depth and movement.

Team reputation, league table position and head-to-head records are weak when isolated.

## 10. LIVE intelligence

LIVE analysis requires current statistics and exact fresh prices. It should compare:

- current state versus prematch expectation;
- recent interval versus full-match aggregate;
- territory versus chance quality;
- score incentives versus actual tactical behaviour;
- sporting thesis versus exact market response;
- supporting evidence versus invalidators.

No LIVE thesis survives past its configured freshness horizon without revalidation.

## 11. Committee use

The Bible provides evidence vocabulary; it does not approve picks.

Committee members must be able to veto for:

- stale or unverifiable evidence;
- identity mismatch;
- double counting;
- missing contradiction analysis;
- unsupported causal claim;
- market unsupported by the sporting thesis;
- probability/Value failure;
- excessive uncertainty;
- incomplete human-readable explanation.

## 12. Training and assessment

Analyst or model training should include:

- separating observation from interpretation;
- identifying independence groups;
- writing falsifiable theses;
- detecting pressure without threat;
- distinguishing score effects from genuine tactical change;
- identifying stale or contradictory evidence;
- refusing a candidate when evidence is incomplete.

Assessment should favour calibrated rejection over confident invention.

## 13. Change governance

Every new signal must include:

- definition;
- required source fields;
- calculation window;
- freshness rule;
- independence group;
- supporting and contradicting uses;
- known failure modes;
- test or historical evaluation plan;
- owner and version.

No Bible change automatically changes production thresholds or committee policy. Runtime adoption requires a separate focused implementation, tests, CI and production validation.
