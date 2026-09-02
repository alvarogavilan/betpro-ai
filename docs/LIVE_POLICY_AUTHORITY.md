# BetPro LIVE Policy Authority

Current authority: 2026-09-02.

This file mirrors the executable authority in `src/policy/live-policy.js` and is a machine- and human-readable guardrail for LIVE policy. It supersedes older video-intelligence cycles, issue comments and legacy tests when they conflict with it. Issue #837 must mirror this contract.

## Bookmakers
- Bet365 is **mandatory** for every governed LIVE single.
- Governed LIVE also requires **at least 3 distinct exact bookmaker identities** on the same fixture, market, selection, line and period.
- Required governed contract: `pricingPolicy: 'BET365_PRIMARY_THREE_BOOKMAKER_CONSENSUS'`, `minimumBookmakersRequired: 3`, `bet365Mandatory: true`, `peerDepthOptional: false`.
- Missing an exact Bet365 quote must fail closed with `BET365_VERIFICATION_REQUIRED`.
- Fewer than 3 distinct exact bookmaker identities must fail closed with `THREE_BOOKMAKER_CONSENSUS_REQUIRED`.
- Acquisition limitations never relax the promotion gate. If the subscribed odds-api.io plan exposes only Bet365 and Winamax FR, the system must remain blocked until a legitimate additional LIVE peer is available from an already-authorized source or a separately validated integration. No API purchase is implied or authorized.
- PREMATCH remains independent and keeps its own separate bookmaker gate.

## Mandatory LIVE execution quality
- Real Bet365 fixture.
- Exact market, selection, line when applicable, and period.
- Real exact quotes from Bet365 plus enough exact peer bookmakers to reach >=3 total distinct bookmakers.
- Bet365 decimal odds >= `1.40` at generation, candidate eligibility, CEO Telegram review, `PENDING_HUMAN_REVIEW`, approval, revalidation and publication. No legacy candidate bypass.
- CEO/manual-review Bet365 quote age <= `60s`.
- General LIVE provider freshness <= `900s`; the <=60s CEO/manual gate remains stricter.
- Immediate current fixture-state and exact Bet365 quote revalidation before publication.
- Independent BetPro model probability/fair price, positive edge and EV under existing thresholds.
- Real LIVE statistics/signals, deep historical evidence, sporting evidence, verified context/news/incidents where materially applicable, committee/evidence controls, Shadow Ledger controls and human review.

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
