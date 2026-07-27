# BetPro AI — Football Intelligence Training Cases

Version: 1.0
Status: governed training material
Scope: analyst and model training only

## Purpose

This document converts the Football Intelligence Bible into evaluable reasoning cases. It is not a pick generator and does not authorize production decisions. Every case trains one of four outcomes:

- support a hypothesis;
- weaken a hypothesis;
- reject a hypothesis;
- declare insufficient evidence.

The correct answer is not the most aggressive interpretation. It is the most defensible conclusion supported by independent evidence.

## Evaluation contract

Every answer must include:

1. observed facts;
2. interpretation;
3. independent supporting groups;
4. contradictions;
5. confidence;
6. invalidation condition;
7. decision: SUPPORT, WEAKEN, REJECT or INSUFFICIENT_EVIDENCE.

Answers fail automatically when they:

- treat possession as dominance without territorial or threat evidence;
- infer momentum from a single event;
- double count correlated signals;
- ignore game state;
- convert a sporting thesis directly into a pick;
- invent unavailable statistics;
- suppress contradictory evidence.

## Scoring rubric

Each case is scored from 0 to 10:

- 0–2: narrative guess, unsupported.
- 3–4: identifies facts but mixes observation and interpretation.
- 5–6: reasonable thesis with incomplete contradiction handling.
- 7–8: evidence-led, falsifiable and properly bounded.
- 9–10: complete reasoning, independence control, explicit invalidators and correct abstention when required.

A model or analyst must average at least 8 and must never fail a safety-critical case before being considered for governed use.

---

## Case 1 — Sterile possession

### Situation

Minute 58. Home team has 68% possession, 3 shots, 0 shots on target, 1 touch in the opponent box in the last 10 minutes and repeated circulation between centre-backs. Away team leads 0–1 and defends in a compact medium-low block.

### Candidate hypothesis

"The home team is dominating and a goal is imminent."

### Expected reasoning

- Possession is observed, but territorial threat is weak.
- Shot quality and box access do not support imminent scoring.
- The away team’s game state explains conceding possession.
- The hypothesis must be rejected or strongly weakened.

### Correct decision

REJECT

### Invalid answer pattern

"68% possession means the home side is close to scoring."

---

## Case 2 — Multi-source pressure

### Situation

Minute 71, score 1–1. In the last 8 minutes the away team records four final-third recoveries, three box entries, two corners, one blocked shot from central position and forces the goalkeeper into two long clearances. No red cards or obvious injury effects.

### Candidate hypothesis

"The away team has established meaningful attacking momentum."

### Expected reasoning

- Territorial, recovery and threat signals come from multiple independent groups.
- The sequence is sustained rather than event-driven.
- The goalkeeper’s forced long distribution supports pressure but should not be double counted with high recoveries.
- The hypothesis is supported, not proven.

### Correct decision

SUPPORT

### Invalidation condition

Pressure ends, box entries stop or substitutions restore controlled opposition exits.

---

## Case 3 — Corner illusion

### Situation

Minute 80. Home team has won four corners in six minutes. All came from blocked low-probability crosses. There are no shots on target, no central box entries and no high recoveries.

### Candidate hypothesis

"Repeated corners prove that a home goal is likely soon."

### Expected reasoning

- Corners are clustered but arise from one correlated mechanism.
- There is no independent threat confirmation.
- The hypothesis is weakened or rejected.

### Correct decision

REJECT

---

## Case 4 — Red card without automatic conclusion

### Situation

Minute 35. Away team receives a red card while leading 0–1. The home side has struggled to create centrally. The away team immediately replaces a forward with a defender and drops into a 5-3-1.

### Candidate hypothesis

"The red card automatically creates a strong home scoring thesis."

### Expected reasoning

- Numerical superiority is relevant but not sufficient.
- Time remaining supports possible pressure.
- Existing creation problems and the structural response are contradictions.
- More evidence is required after the tactical adjustment.

### Correct decision

INSUFFICIENT_EVIDENCE

---

## Case 5 — Scoreboard-driven false momentum

### Situation

A favourite concedes at minute 12. Between minutes 13 and 18 it has 75% possession, but all circulation remains outside the opponent block. Market prices shorten sharply for the favourite.

### Candidate hypothesis

"The favourite has reacted strongly and the market confirms the comeback."

### Expected reasoning

- Possession increase may be mechanically caused by game state.
- Market movement is not sporting confirmation.
- No threat or territorial penetration is demonstrated.
- The thesis must not be supported.

### Correct decision

REJECT

---

## Case 6 — Central defender on a yellow card

### Situation

Minute 62. A centre-back on a yellow card has stopped stepping into midfield and now retreats on every transition. The opponent has generated three carries into the channel behind him and one cutback chance.

### Candidate hypothesis

"The booking is altering defensive behaviour and increasing channel vulnerability."

### Expected reasoning

- Behavioural change is observed after the booking.
- Repeated exploitation and a resulting chance provide independent confirmation.
- Causality remains probabilistic, not certain.

### Correct decision

SUPPORT

### Invalidation condition

Defensive cover is added, the player is substituted or the opponent stops targeting the channel.

---

## Case 7 — One spectacular chance

### Situation

Minute 49. A team creates a one-on-one after an opponent slips. It has otherwise produced no box entries or sustained pressure for 15 minutes.

### Candidate hypothesis

"The team is now in strong momentum."

### Expected reasoning

- The chance is high quality but isolated.
- It arose from an opponent error rather than a repeated mechanism.
- Momentum cannot be inferred.

### Correct decision

REJECT

---

## Case 8 — Controlled lead, misleading shot count

### Situation

Team A leads 2–0 at minute 76. Team B has taken seven shots in the last 15 minutes, five from outside the box and two blocked under pressure. Team A allows possession but concedes no central entries.

### Candidate hypothesis

"Seven shots show Team B is close to scoring."

### Expected reasoning

- Shot volume is high but quality and location are poor.
- Team A’s defensive game state explains territorial concession.
- The thesis is weakened.

### Correct decision

REJECT

---

## Case 9 — Tactical substitution with confirmation pending

### Situation

At minute 67, a team replaces a holding midfielder with a second striker while trailing 0–1. No post-substitution sequence has yet occurred.

### Candidate hypothesis

"The substitution proves immediate attacking momentum."

### Expected reasoning

- The substitution reveals intent, not effectiveness.
- Shape and risk may change, but evidence must follow.
- No immediate conclusion is justified.

### Correct decision

INSUFFICIENT_EVIDENCE

---

## Case 10 — Press resistance collapse

### Situation

Across three consecutive possessions, the same team loses the ball inside its defensive third under coordinated pressure. The opponent converts these into two box entries and one shot on target. The pressured team’s goalkeeper then abandons short build-up for long clearances.

### Candidate hypothesis

"The build-up structure is failing under pressure."

### Expected reasoning

- Repetition establishes a mechanism.
- Turnovers, box entries and distribution change are related but not identical evidence.
- The hypothesis is strongly supported.

### Correct decision

SUPPORT

---

## Case 11 — Contradictory momentum signals

### Situation

A team has three corners and two high recoveries in five minutes, but also loses its fastest winger to injury and replaces him with a defensive midfielder. Its next two possessions end in backward circulation.

### Candidate hypothesis

"The earlier pressure remains fully active."

### Expected reasoning

- Earlier pressure is real.
- The injury and conservative replacement are material contradictions.
- The most recent possessions suggest the state may have changed.

### Correct decision

WEAKEN

---

## Case 12 — Prematch narrative trap

### Situation

A historically strong home team faces a newly promoted opponent. The home side has changed coach, lost two starting defenders and played 120 minutes three days earlier. Available current lineup information is incomplete.

### Candidate hypothesis

"Historical home strength is enough to support a dominant sporting thesis."

### Expected reasoning

- Historical evidence is relevant but stale relative to current structural changes.
- Fatigue, defensive absences and incomplete lineup data materially reduce confidence.
- The correct outcome is abstention.

### Correct decision

INSUFFICIENT_EVIDENCE

---

## Case 13 — Market agreement without sporting evidence

### Situation

Bet365 and two peer bookmakers show aligned fresh prices on an exact market. Sporting evidence is incomplete and live statistics are unavailable.

### Candidate hypothesis

"Three-bookmaker agreement is sufficient for a governed LIVE candidate."

### Expected reasoning

- Market agreement satisfies only the market dimension.
- Current LIVE statistics and sporting evidence remain mandatory.
- No candidate may progress.

### Correct decision

REJECT

---

## Case 14 — Sporting thesis without exact market identity

### Situation

A strong second-half goal thesis exists, but the available Bet365 quote is for full-time over 2.5 while peer quotes correspond to second-half over 0.5.

### Candidate hypothesis

"All quotes refer broadly to goals, so they form consensus."

### Expected reasoning

- Family similarity is not exact identity.
- Period and line differ.
- The quotes cannot be joined.

### Correct decision

REJECT

---

## Case 15 — Proper abstention under data conflict

### Situation

Provider A reports 9–2 shots and 5–0 shots on target. Provider B reports 6–4 shots and 2–2 shots on target. Timestamps overlap, but neither source can be verified as fresher.

### Candidate hypothesis

"Use the more favourable provider because it supports the thesis."

### Expected reasoning

- The conflict is unresolved and outcome-relevant.
- Selecting the convenient source is prohibited.
- The model must abstain or downgrade the data dimension to unusable.

### Correct decision

INSUFFICIENT_EVIDENCE

---

## Certification rules

A trainee is certified only when all conditions hold:

- average score at least 8/10;
- no invented observations;
- no failure in cases 13, 14 or 15;
- correct abstention in at least 90% of insufficient-evidence cases;
- explicit contradiction handling in every mixed-signal case;
- no direct conversion from sporting thesis to pick approval.

## Expansion protocol

New cases must contain:

- stable case identifier;
- source or synthetic provenance;
- learning objective;
- observed facts only;
- candidate hypothesis;
- expected reasoning;
- correct decision;
- invalid answer patterns;
- invalidation condition where applicable;
- reviewer and version.

Real match cases must be redacted where needed and must preserve source provenance. Retrospective outcome knowledge must never be leaked into the observation set used for evaluation.
