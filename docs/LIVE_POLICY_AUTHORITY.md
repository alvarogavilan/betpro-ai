# BetPro LIVE Policy Authority

Current owner instruction: 2026-09-03.

This file mirrors the executable authority in `src/policy/live-policy.js`. Any older note, test, issue comment or autonomous-session statement that permits Bet365-only LIVE is superseded by this contract.

## Bookmakers
- Bet365 is mandatory for every governed LIVE single.
- Governed LIVE requires at least 3 distinct exact bookmaker identities on the same fixture, market, selection, line when applicable and period.
- Required contract: `pricingPolicy: 'BET365_PRIMARY_THREE_BOOKMAKER_CONSENSUS'`, `minimumBookmakersRequired: 3`, `bet365Mandatory: true`, `peerDepthOptional: false`.
- Missing exact Bet365 fails closed with `BET365_VERIFICATION_REQUIRED`.
- Fewer than 3 distinct exact bookmakers fails closed with `THREE_BOOKMAKER_CONSENSUS_REQUIRED`.
- Provider/account limitations never relax the promotion gate. No API purchase is implied or authorized.

## Mandatory LIVE execution quality
- Real Bet365 fixture and exact market identity.
- Bet365 decimal odds >= `1.40` at generation, eligibility, CEO review, `PENDING_HUMAN_REVIEW`, approval, revalidation and publication.
- CEO/manual-review Bet365 quote age <= `60s`.
- General LIVE provider freshness <= `900s`.
- Immediate fixture-state and exact Bet365 quote revalidation before publication.
- Independent BetPro model probability/fair price, positive edge and EV under existing thresholds.
- Real LIVE statistics/signals, historical and sporting evidence, verified context/incidents where material, committee/evidence controls, Shadow Ledger and human review.

## Publication and settlement
- One canonical detailed CEO LIVE dossier only.
- Required approval actions remain Premium, Gratis, X, Todos, Descartar and Revalidar ahora.
- If mandatory evidence is incomplete, keep the candidate internal and do not notify CEO.
- Persist channel provenance and official deterministic settlement before result publication.
- Telegram and X settlement delivery remain independent and idempotent.

## Combinations
- LIVE remains excluded from combinations/parlays.
- PREMATCH remains independent.

## Safety
Never fabricate bookmaker attribution, odds, timestamps, statistics, identities, probability, news, settlement evidence or publication evidence. No automatic betting or payments. No API purchase without explicit authorization.
