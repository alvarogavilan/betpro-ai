# BetPro AI — Video Intelligence

Purpose: treat public/legal video as discovery only, deduplicate ideas, corroborate them independently, and turn useful ideas into measurable hypotheses without bypassing governed pick controls.

## Non-negotiable LIVE contract

- Bet365 exact and fresh is mandatory.
- Minimum 3 exact bookmakers on the same market/selection/line/period is mandatory.
- Quote freshness <= 900 seconds.
- Positive Value/model output, current LIVE stats, historical/sporting/market evidence, committee approval, Shadow Ledger and human review remain mandatory.
- No fabricated inputs, no guaranteed-profit systems, no martingales/chasing, no automatic betting, no new paid API without explicit authorization.

## Dedup register

### VI-2026-08-30-08A — Rate-limit control as part of LIVE state machine
Status: corroborated / production-compatible / no new spend.

Discovery theme: engineering videos and talks on 429 handling, exponential backoff, jitter, cache-first reads and narrowing hot polling.

Independent corroboration:
- odds-api.net documentation: treat 429 as a control signal; honor Retry-After; exponential backoff with jitter; narrow polling breadth; preserve freshness timestamps.
- GoalDir documentation: distinguishes daily quota from short-window burst limits and exposes Retry-After on 429.

Measured hypothesis: cache-first + bounded backoff should increase matched-fixture -> odds-payload conversion per provider request without increasing stale-quote acceptance. Primary metrics: payloadFixtures/providerRequests, 429 rate, quoteAgeMs, matchedFixtures, verifiedCandidates.

Production note: previous BetPro P0 work already implemented batching/cache/cooldown. Do not duplicate unless a fresh exact-main cycle proves a new N>0->0 at the provider boundary.

### VI-2026-08-30-08B — Odds movement must be recorded as time series, not a single snapshot
Status: experiment only.

Discovery theme: market-microstructure/odds-movement videos.

Independent corroboration:
- Scorio documents tick-level price history and movers as explicit primitives.
- odds-api.net recommends storing as-of timestamps and snapshot/delta state so stale prices remain visible.

Frozen hypothesis: for a candidate already passing all existing gates, short-horizon Bet365 movement plus cross-book dispersion may improve calibration over static price alone. Evaluate only OOS/prospectively with Brier score, log loss, calibration slope/intercept and realized closing/next-snapshot movement. No production weight until validated.

### VI-2026-08-30-08C — LIVE xG/SOT must be contextualized by game state
Status: experiment only; previously discovered, retained as deduplicated hypothesis.

Hypothesis: scoreline, red-card state and substitutions can change the interpretation of raw xG/SOT/pressure. Compare contextualized features vs raw signals on frozen OOS/prospective samples using Brier/log loss/calibration. No gate change.

### VI-2026-08-31-09A — Probability evaluation must freeze scoring conventions
Status: experiment governance / corroborated / no production change.

Discovery theme: probability-calibration videos and forecasting explainers using Brier score, log loss and reliability plots.

Independent corroboration: current football calibration references emphasize that Brier values are not comparable unless the multiclass normalization convention is fixed, and log-loss comparisons must use the same epsilon/clipping and renormalization rules. Reliability should also be inspected by predeclared segments rather than only aggregate accuracy.

Frozen hypothesis/protocol: every future LIVE probability experiment must pre-register (a) Brier convention, (b) log-loss base and epsilon, (c) calibration bins or slope/intercept method, (d) OOS/prospective split, and (e) bookmaker/no-vig baseline. Promotion requires improvement versus the frozen baseline on Brier/log loss without materially worsening calibration and without changing any current LIVE gate.

Reason for dedup: this is an evaluation-discipline improvement, not a new predictor and not a P0 blocker fix. It must not delay the first real LIVE candidate.

### VI-2026-08-31-10A — Effective playing time / stoppage time is a LIVE state variable
Status: experiment only / independently corroborated / no production change.

Discovery theme: in-play forecasting material that treats time remaining as dynamic rather than assuming a constant 90-minute scoring clock.

Independent corroboration:
- Maia et al., International Journal of Forecasting (2026), model goal events with dynamic regressors and model stoppage-time length explicitly; in their Brazilian Serie A sample, close second-half score states were associated with materially longer stoppage time.
- Klemp, Wunderlich & Memmert, Scientific Reports (2021), show that in-play event/positional information adds forecasting information beyond static match state.
- JRSS Series A real-time soccer forecasting work notes systematic event-intensity structure around stoppage-time and the need to distinguish effective match state from a naive minute index.

Frozen hypothesis: for candidates that already satisfy every governed LIVE gate, adding an explicitly defined effective-time / expected-stoppage-time state should improve calibrated next-goal and terminal-outcome probabilities versus the same model using nominal minute only. Pre-register competition/season, score-state strata and stoppage-time convention; evaluate chronologically OOS and prospectively with frozen Brier/log-loss/calibration metrics. Do not infer or fabricate announced added time when the provider has not supplied it, and do not use this feature to bypass fresh statistics, Bet365, >=3 bookmakers, Value, evidence, committee, Shadow Ledger or human review.

Reason for dedup: this is distinct from VI-08C. VI-08C contextualizes attacking signals by score/cards/substitutions; VI-10A tests whether the remaining effective opportunity window itself carries incremental calibrated information.

### VI-2026-08-31-11A — Substitution impact should be player- and action-quality aware, not a binary momentum flag
Status: experiment only / independently corroborated / no production change.

Video discovery:
- StatsBomb public conference material on estimating the xG impact of actions and checking whether action-value models learn the intended football mechanism.
- Friends of Tracking public football-analytics lectures on action valuation / expected threat provide the broader pre-shot framework; treated as discovery only, not copied as a model specification.

Independent corroboration:
- Mahmudlu, Karakuş & Arkadaş (2025/2026 preprint), a hierarchical Bayesian counterfactual xG framework, finds material player-specific differences when reallocating otherwise similar shooting opportunities and explicitly studies substitution-style counterfactuals.
- Empirical work on football reference points/game state finds coaches change substitution type when trailing, so the occurrence of a substitution is endogenous to score state rather than an independent generic momentum signal.

Frozen hypothesis: among LIVE candidates already passing all governed data/market gates, a substitution feature that encodes verified incoming/outgoing player historical role/finishing/action-value context plus score state should outperform a binary `substitution happened` feature. Compare three frozen variants: (A) no substitution feature, (B) binary substitution event, (C) player/context-aware substitution feature. Evaluate chronologically OOS then prospectively on Brier score, log loss, calibration slope/intercept and market-relative probability residuals. Require adequate sample size by competition and red-card/score-state strata. Missing player identity or history stays missing; never infer ability from a name or reputation.

Promotion rule: downstream only. It cannot modify the current LIVE production path, odds gates, freshness, bookmaker count, evidence requirements, committee, Shadow Ledger or human review unless the frozen experiment produces a material replicated OOS/prospective improvement.

### VI-2026-08-31-13B — Falsify generic post-goal “momentum” before using it
Status: experiment only / independently corroborated / no production change.

Video discovery context:
- Public Soccermatics / Friends of Tracking material is useful for decomposing game flow into measurable event, spatial and action-value variables rather than relying on narrative momentum. StatsBomb public conference videos likewise motivate testing whether a model learns the football mechanism intended, rather than accepting an intuitive label as a feature.

Independent corroboration:
- Ötting (Economic Inquiry, 2025), studying 431 football matches with a 1-1 equalizer and controlling for pre-match strength, match minute and red-card state, reports no statistically significant evidence that scoring the equalizer itself generates a higher subsequent win probability than conceding it.
- The same study finds minute, pre-match market expectation and being a player down materially explain the subsequent win probability, reinforcing their role as explicit confounders when any momentum-like feature is evaluated.

Frozen falsification hypothesis: generic `team just scored / equalized` momentum should add no material calibrated predictive value once minute, score state, red-card state, pre-match/no-vig market prior and verified recent event-pressure features are controlled. Compare (A) frozen game-state baseline, (B) baseline + binary recent-goal/equalizer flag, and (C) baseline + predeclared measurable pressure/action-quality window. Evaluate chronologically OOS and then prospectively using Brier score, log loss, calibration slope/intercept and bookmaker-relative residuals, with league/time splits and minimum sample sizes predeclared.

Promotion rule: a narrative or binary momentum feature cannot reach production merely because it looks directionally plausible. Only replicated incremental OOS/prospective improvement can promote a measurable pressure/action-quality feature, and all existing Bet365, >=3 bookmaker, <=900s freshness, Value, evidence, committee, Shadow Ledger and human-review gates remain unchanged.

### VI-2026-08-31-14A — Red-card impact must be interaction-aware, not a universal binary penalty
Status: experiment only / independently corroborated / no production change.

Video discovery context:
- Public football-analytics lectures from Friends of Tracking / Soccermatics repeatedly motivate dynamic match-state modelling rather than interpreting isolated events as context-free signals. This cycle treats those videos only as discovery and does not copy any model specification.

Independent corroboration:
- Maia, Pennanen, da Silva & Targino, International Journal of Forecasting (2026), find dynamic regressors materially improve in-game prediction and report a large reduction in the penalised team's goal intensity after a red card, alongside separate score-state effects.
- Badiella Busquets et al., Annals of Operations Research (2022), model 1,826 top-five-European-league matches and find the sending-off effect varies with home/away status, team strength, goal difference and time evolution; the effect is therefore not well represented by one fixed red-card coefficient.

Frozen hypothesis: for LIVE candidates already satisfying every governed input and market gate, an interaction-aware red-card state `{side penalised, minute/time remaining, score difference, home/away, frozen pre-match team-strength prior}` should outperform a single binary `redCard=true` feature. Compare (A) no card feature, (B) binary red-card flag, and (C) predeclared interaction-aware card state. Evaluate chronologically OOS then prospectively by competition using frozen Brier score, log loss, calibration slope/intercept and bookmaker/no-vig-relative residuals. Require minimum samples per interaction stratum and shrink/abstain rather than extrapolate when sparse.

Promotion rule: downstream only. No production weight, threshold or pick-gate change unless replicated OOS/prospective improvement is material. Bet365 exact/fresh, >=3 exact bookmakers, <=900s freshness, positive Value, evidence, committee, Shadow Ledger and human review remain mandatory.

## Current P0 policy correction

PR #1258 restored mandatory LIVE Bet365 + >=3 bookmaker consensus after #1257 reintroduced peer-optional behavior. Issue #837 was updated so the authoritative policy cannot silently regress again.

## Current evidence discipline

The old persisted production snapshot (12 LIVE fixtures -> 125 Bet365 catalog events -> 2 exact matches -> 0 payload fixtures, nearest blocker ODDS_API_IO_RATE_LIMITED) predates current main. It is historical context only. The next engineering change must be driven by a fresh exact-current-main production cycle and its first N>0 -> 0 cut.

Production-source verification on 2026-08-31: code commit `8e7c2bb23dacb395955d1a490496e563a0b8f84d` has a successful Cloudflare Workers production check (Build `6dc0cf68-9765-48d6-ab3e-0ebb6ad77140`, Version `dd549a71-0b00-4d9b-ad8a-610d4cda6b4d`). Subsequent `main` commits `fb62cc1...` and `89d12a7...` are documentation-only `[skip ci]`. No fresh persisted post-deploy LIVE funnel was available during this intelligence cycle, so no additional P0 code change is authorized by evidence.

Automation verification 2026-08-31 14:45 Europe/Madrid: exact current `main` is `efeacb17cf727e0e3b986b28018486104dc2aa2f`; Cloudflare Workers check for that exact SHA completed successfully (Build `abb19963-6803-4434-8a8a-db042f2d8efe`, Version `02e0f852-f4b2-4984-a419-5b874c35747a`). The latest commit only adds private CEO LIVE near-miss diagnostics. No fresh persisted LIVE funnel after this deployment is available in issue #837, so this cycle does not claim a new N>0->0, PRODUCTION_CANDIDATE or PENDING_HUMAN_REVIEW and does not authorize another P0 production patch.