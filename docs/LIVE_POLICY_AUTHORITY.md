# BetPro LIVE Policy Authority

Current owner instruction: 2026-09-02.

This file mirrors the executable authority in `src/policy/live-policy.js` and is the machine- and human-readable guardrail for governed LIVE promotion. The current instruction supersedes older autonomous notes, issue comments, tests, and any earlier Bet365-only exception when they conflict with it.

## Bookmakers
- Bet365 is **mandatory** for every governed LIVE candidate.
- A governed LIVE candidate requires **at least 3 distinct exact bookmakers in total**, including Bet365.
- Required contract: `pricingPolicy: 'BET365_PLUS_MARKET_CONSENSUS'`, `minimumBookmakersRequired: 3`, `bet365Mandatory: true`, `peerDepthOptional: false`.
- Missing an exact Bet365 quote on the same fixture, market, selection, line and period fails closed with `BET365_VERIFICATION_REQUIRED`.
- Fewer than 3 distinct exact bookmakers fails closed with `THREE_BOOKMAKER_CONSENSUS_REQUIRED`.
- Provider-plan limitations never justify lowering this gate. If only one or two real bookmakers are available, the candidate remains blocked while additional legal existing sources are evaluated.

## Mandatory LIVE execution quality
- Real Bet365 fixture.
- Exact fixture, market, selection, line when applicable, and period across all quotes used for consensus.
- Bet365 decimal odds >= `1.40` at generation, candidate eligibility, CEO Telegram review, `PENDING_HUMAN_REVIEW`, approval, revalidation and publication. No legacy candidate bypass.
- CEO/manual-review Bet365 quote age <= `60s`.
- General LIVE provider freshness <= `900s`; the <=60s CEO/manual gate remains stricter.
- Immediate current fixture-state and exact Bet365 quote revalidation before publication.
- Independent BetPro model probability/fair price and positive Value/EV under existing thresholds.
- Real LIVE statistics/signals, deep historical evidence, sporting evidence, verified context/news/incidents where materially applicable, committee/evidence controls, Shadow Ledger controls and human review.

## Validation discipline
- Video or social content is discovery evidence only, never production authority.
- Any new signal, provider strategy or model feature remains experiment-only until OOS and prospective-frozen validation succeeds.
- No downstream improvement may delay a legitimate pick that already satisfies every governed gate.

## Channels
- One canonical detailed CEO LIVE dossier only; no vague near-miss or competing legacy short Telegram format.
- Required approval actions: Premium, Gratis, X, Todos, Descartar, Revalidar ahora.
- If mandatory evidence is incomplete, keep candidate internal and do not notify CEO.
- The same logical pick must not be sent repeatedly because of retries, refreshed odds, regenerated explanations or template/version changes.

## Publication and settlement
- Persist channel provenance for every genuinely published pick.
- Persist the official deterministic result before attempting result publication.
- Telegram and X settlement delivery are independent and idempotent per channel.
- When real IDs exist, the settlement message replies to the original Telegram message and original X post.
- Never create an X result for a pick that was not genuinely published to X.
- Result copy must be factual, non-guaranteed, include the verified final score, original selection and published Bet365 odds, and use relevant non-spam hashtags.

## Combinations
- LIVE is excluded from combinations/parlays.
- PREMATCH remains independent.

## Safety
Never fabricate bookmaker attribution, odds, timestamps, statistics, identities, probability, news, settlement evidence or publication evidence. No automatic betting or payments. No API purchase without explicit authorization.