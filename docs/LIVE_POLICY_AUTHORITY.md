# BetPro LIVE Policy Authority

Authoritative CEO directive: 2026-08-31.

This file is a machine- and human-readable guardrail for LIVE policy. It supersedes older video-intelligence cycles, issue comments and legacy tests when they conflict with it. Issue #837 must mirror this contract.

## Bookmakers
- Bet365 is the **only mandatory bookmaker** for LIVE singles.
- Peer bookmakers are optional context only and must never veto a LIVE candidate.
- Required governed contract: `minimumBookmakersRequired: 1`, `bet365Mandatory: true`, `peerDepthOptional: true`.
- `THREE_BOOKMAKER_CONSENSUS_REQUIRED`, `minimumBookmakersRequired: 3`, `INSUFFICIENT_BOOKMAKERS`, or equivalent multi-bookmaker hard gates are forbidden for LIVE.

## Mandatory LIVE execution quality
- Real Bet365 fixture.
- Exact market, selection, line when applicable, and period.
- Real Bet365 quote.
- Bet365 decimal odds >= `1.40` at generation, candidate eligibility, CEO Telegram review, `PENDING_HUMAN_REVIEW`, approval, revalidation and publication. No legacy candidate bypass.
- CEO/manual-review Bet365 quote age <= `60s`.
- Immediate current fixture-state and exact Bet365 quote revalidation before publication.
- Independent BetPro model probability/fair price, positive edge and EV under existing thresholds.
- Real LIVE statistics/signals, deep historical evidence, sporting evidence, verified context/news/incidents where available, committee/evidence controls, Shadow Ledger controls and human review.

## Channels
- One canonical detailed CEO LIVE dossier only; no vague near-miss or competing legacy short Telegram format.
- Required approval actions: Premium, Gratis, X, Todos, Descartar, Revalidar ahora.
- If mandatory evidence is incomplete, keep candidate internal and do not notify CEO.

## Combinations
- LIVE is excluded from combinations/parlays.
- PREMATCH remains independent.

## Safety
Never fabricate bookmaker attribution, odds, timestamps, statistics, identities, probability, news or evidence. No automatic betting or payments. No API purchase without explicit authorization.
