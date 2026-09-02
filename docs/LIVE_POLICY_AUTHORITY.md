# BetPro LIVE Policy Authority

Standing governed LIVE contract, reaffirmed 2026-09-02.

This file mirrors the executable authority in `src/policy/live-policy.js`. When comments, experiments, historical PRs, autonomous-session notes or stale tests conflict with this contract, this contract and the executable policy take precedence.

## Bookmakers
- Bet365 is mandatory for every governed LIVE single.
- At least **3 distinct bookmakers** are mandatory on the exact same fixture, market, selection, line (when applicable) and period.
- Required governed contract: `pricingPolicy: 'BET365_PRIMARY_THREE_BOOKMAKER_CONSENSUS'`, `minimumBookmakersRequired: 3`, `bet365Mandatory: true`, `peerDepthOptional: false`.
- Missing exact Bet365 evidence fails closed with `BET365_VERIFICATION_REQUIRED`.
- Fewer than 3 distinct exact bookmakers fails closed with `THREE_BOOKMAKER_CONSENSUS_REQUIRED`.
- A provider-plan limitation is a data-supply blocker, never authorization to lower this gate.

## Mandatory LIVE execution quality
- Real Bet365 fixture and real Bet365 quote.
- Exact market, selection, line when applicable, and period across all evidence used for consensus.
- General provider freshness <= `900s`; CEO/manual-review Bet365 quote age <= `60s`.
- Bet365 decimal odds >= `1.40` at candidate generation, review, approval, revalidation and publication.
- Immediate fixture-state and exact Bet365 quote revalidation before publication.
- Independent BetPro probability/fair price, positive Value/EV under existing thresholds.
- Real LIVE statistics/signals, historical evidence, verified incidents/context where materially applicable, evidence controls, committee, Shadow Ledger and human review.
- No automatic betting.

## Validation discipline
No video, article, model tweak or provider workaround may change production directly. Every downstream hypothesis stays experimental until OOS/prospective frozen validation shows material improvement without degrading calibration, freshness, coverage or governance.

## Channels and settlement
- One canonical detailed CEO LIVE dossier only.
- Required human approval remains in force before publication.
- Persist provenance and Shadow Ledger evidence for genuinely published picks.
- Settlement remains deterministic and channel-idempotent.

## Safety
Never fabricate bookmaker attribution, odds, timestamps, statistics, identities, probability, news, settlement evidence or publication evidence. No API purchase without explicit authorization.
