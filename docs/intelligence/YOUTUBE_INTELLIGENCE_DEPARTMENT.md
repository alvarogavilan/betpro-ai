# BetPro AI — YouTube Intelligence Department

Status: ACTIVE RESEARCH LANE
Priority: P0 when a finding can unblock a real LIVE pick; otherwise P2 and must never delay the LIVE production lane.

## Purpose

Build a permanent, multilingual video-intelligence capability that discovers practical football-analysis, quantitative-betting, market-microstructure, data-engineering, sports-science, growth and publishing techniques from public video sources and converts only reproducible findings into governed BetPro experiments.

This department is implemented as an agent swarm / work queue, not as a claim of literal human headcount. The logical workforce can be sharded into thousands or millions of independent research tasks while preserving one evidence ledger and one promotion gate.

## Non-negotiable scientific rule

A YouTube video is a discovery source, never sufficient proof by itself. No claim such as “winning strategy”, “guaranteed profit”, “secret system”, “fixed match”, or “sure bet” can change production behavior without independent evidence and an out-of-sample test. No video may weaken Bet365 mandatory, >=3 valid bookmakers, quote freshness <=900 s, exact market identity, positive Value/EV, evidence requirements, committee vetoes, Shadow Ledger, human review, publication controls or the prohibition on automatic betting.

## Swarm architecture

1. Discovery swarm — searches YouTube and public video indexes in English, Spanish, Portuguese, Italian, French, German and other useful languages for LIVE football, expected goals, shot quality, pressure, red cards, substitutions, pace, game state, odds movement, closing-line value, bookmaker margin, market making, arbitrage theory, probability calibration, Kelly sizing, model validation, API engineering, X growth and Telegram distribution.
2. Triage swarm — removes promotional-only, unverifiable, martingale/chasing, guaranteed-profit and stale-platform content.
3. Extraction swarm — stores metadata, timestamped claims and concise original summaries only. Never republishes full copyrighted transcripts.
4. Verification swarm — cross-checks each actionable claim against primary documentation, papers, historical BetPro data and current production telemetry.
5. Experiment swarm — translates surviving claims into frozen hypotheses with train/validation/holdout or prospective tests.
6. LIVE application swarm — maps validated football findings to current live features without changing hard safety gates.
7. Market application swarm — evaluates odds movement, consensus, vig removal, CLV and price-discovery techniques against BetPro market evidence.
8. Reliability swarm — evaluates calibration, Brier/log loss, CLV and out-of-sample stability instead of judging a method by a short winning streak.
9. Growth swarm — extracts truthful X/Telegram content and distribution methods; no fake records, followers or engagement.
10. Red-team swarm — actively tries to falsify every proposed edge before it can reach production.

## Promotion states

- DISCOVERED: interesting public video found.
- SUMMARISED: original internal summary and claim map completed.
- CORROBORATED: claim supported by independent evidence.
- EXPERIMENT_READY: measurable hypothesis and test protocol defined.
- VALIDATED_OOS: survived frozen out-of-sample/prospective validation.
- PRODUCTION_CANDIDATE: safe implementation proposed without changing hard gates.
- REJECTED: failed evidence, reproducibility, economics or safety.

## P0 LIVE feature families to test

The first application target is the existing LIVE-only funnel. The department should test whether the following features add calibrated predictive information beyond the current model: score/minute/game state; shots and shots on target; expected-goal or shot-quality proxies when legitimately available; dangerous-possession/territorial-pressure proxies; corner and card state; red cards; substitutions; momentum persistence versus mean reversion; pre-match strength priors; current live price movement; cross-book consensus; time since last meaningful attacking event; and league/team-specific pace baselines.

Every feature experiment must answer: does it improve probability calibration or out-of-sample Value prediction after removing bookmaker margin, and does the improvement persist after transaction/price movement effects? Correlation alone is not enough.

## Immediate practical lessons already promoted to experiment design

### Value before outcome

Public educational material from professional-betting channels repeatedly emphasizes that a bet must be evaluated against its implied probability/price, not merely by whether it wins. BetPro already has Value/EV gating; the department therefore treats this as reinforcement of the existing architecture, not permission to loosen it.

### Closing-line value as a model-health diagnostic

CLV is useful as a longitudinal diagnostic of whether BetPro is obtaining prices that later move in the expected direction. It is not itself proof of profit and must not replace realized-outcome evaluation. For LIVE, an analogous short-horizon price-movement metric should be tested because there is no conventional pre-match close after entry.

### Calibration beats hit-rate theatre

The swarm will evaluate probability estimates with Brier score/log loss/calibration curves and outcome-segment reliability. A 70% hit rate is meaningless without the odds and the predicted probabilities.

### Kelly is sizing, not pick generation

Kelly-criterion material is relevant only after a real edge has been independently established. It cannot create an edge and is not activated for real-money BetPro betting. It may be retained for PAPER risk simulations only.

### Data + market information

Useful videos distinguish model/statistical information from specialist market/news information. BetPro should continue combining sporting evidence with market evidence, while recording which component changed the posterior probability so the contribution can be audited.

## Seed video corpus

The initial high-signal seed is deliberately small and quality-weighted; the crawler expands it continuously.

- Pinnacle — “What Is Closing Line Value (CLV) in Sports Betting?” (2023-10-16). Use: CLV definition and evaluation framework. Discovery URL: https://www.youtube.com/watch?v=TCR4Lke3vGA
- Trademate Sports — “Bankroll Management for Sports Trading and Betting Using the Kelly Criterion for Stake Sizing” (2016-12-08). Use: PAPER-only risk sizing theory; explicitly not a source of predictive edge. Discovery URL: https://www.youtube.com/watch?v=W0mFq4G6s2U
- Odds Now / Bettor Days Ahead — “When is a bet ACTUALLY a bet?” (2025-02-17). Use: value, model-vs-market-information framing and disciplined opportunity definition.
- 8rainbets — “Understanding Closing Line Value (CLV) in Sports Betting” (2023-05-11). Use: secondary CLV explanation plus links to Brier-score/positive-EV evaluation concepts. Discovery URL: https://www.youtube.com/watch?v=CMYacWc27pI

These are discovery sources only. Their claims must be independently corroborated before any production code change.

## P0 integration with current LIVE recovery

The YouTube department must not become another side project. Until the first repeatable LIVE pick exists, its P0 output is limited to findings that can fix or improve a currently observed LIVE N>0→0 stage.

The current application order is:

1. obtain real LIVE fixtures;
2. obtain fresh, identity-safe Bet365 market payload;
3. recover legitimate current match statistics;
4. create market-aligned LIVE signals;
5. obtain >=3 fresh bookmaker prices for exact same market/selection/line;
6. calculate calibrated probability and positive Value;
7. complete historical, sporting and market evidence;
8. committee approval;
9. Shadow Ledger and PENDING_HUMAN_REVIEW;
10. after explicit human approval, governed Telegram/X distribution with real receipts/post IDs.

A video-derived idea may only enter at the earliest failing stage it can genuinely improve.

## Continuous research contract

Each crawler cycle records: source URL/video id, channel, title, publication date, language, topic, claims, timestamps if available, promotional-risk score, evidence grade, independent corroboration, proposed BetPro mapping, test design, result, and final state. Duplicate concepts are clustered so thousands of videos do not create thousands of redundant experiments.

The long-term objective is breadth of discovery with strict compression: millions of searches/tasks may resolve into a small number of validated, reproducible principles. BetPro optimizes for proven information gain, not the number of videos consumed.
