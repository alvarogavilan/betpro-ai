# BetPro LIVE Policy Authority

Authoritative CEO directive: 2026-09-02.

This file mirrors the executable authority in `src/policy/live-policy.js` and is a machine- and human-readable guardrail for LIVE policy. It supersedes older video-intelligence cycles, issue comments and legacy tests when they conflict with it. Issue #837 must mirror this contract.

## Bookmaker
- Bet365 is the **only bookmaker used by BetPro** and is mandatory for every governed LIVE single.
- Governed LIVE promotion requires exactly the Bet365 verification gate; no peer-bookmaker count or cross-bookmaker consensus may block a candidate.
- Required governed contract: `pricingPolicy: BET365_ONLY`, `minimumBookmakersRequired: 1`, `bet365Mandatory: true`, `peerDepthOptional: true`.
- Missing Bet365 on the exact fixture, market, selection, line and period must fail closed with `BET365_VERIFICATION_REQUIRED`.
- `THREE_BOOKMAKER_CONSENSUS_REQUIRED` is forbidden as a LIVE promotion blocker.
- This policy change does not relax any non-bookmaker control.

## Mandatory LIVE execution quality
- Real Bet365 fixture.
- Exact market, selection, line when applicable, and period.
- Real Bet365 quote for the identical market identity.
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
- A pick must reach `PENDING_HUMAN_REVIEW` and receive explicit human approval before any publication.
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
Never fabricate bookmaker attribution, odds, timestamps, statistics, identities, probability, news, settlement evidence or publication evidence. Keep production in dry-run. No automatic betting or payments. No API purchase without explicit authorization.
