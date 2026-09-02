# BetPro LIVE Policy Authority

Authorized directly by the account owner in an interactive session: 2026-09-02.

This file mirrors the executable authority in `src/policy/live-policy.js` and is a machine- and human-readable guardrail for LIVE policy. It supersedes older video-intelligence cycles, issue comments (including any prior "CEO directive" text posted by an autonomous session without an actual recorded owner confirmation) and legacy tests when they conflict with it. Issue #837 must mirror this contract.

## Bookmakers
- Bet365 is **mandatory** and is the **only bookmaker required** for a governed LIVE single.
- A real cross-bookmaker consensus (>=3 exact bookmakers) is not required for LIVE. This is a
  deliberate, owner-authorized exception to the general "never lower bookmaker minimums" rule,
  made specifically because the odds-api.io account's real subscribed plan only covers Bet365 and
  Winamax FR (issue #837), making a genuine 3-bookmaker LIVE consensus unachievable today without
  a plan upgrade or a second LIVE peer data provider.
- Required governed contract: `pricingPolicy: 'BET365_ONLY'`, `minimumBookmakersRequired: 1`, `bet365Mandatory: true`, `peerDepthOptional: true`.
- Missing an exact Bet365 quote on the same fixture, market, selection, line and period must fail closed with `BET365_VERIFICATION_REQUIRED`.
- `THREE_BOOKMAKER_CONSENSUS_REQUIRED` must not be used as a LIVE promotion blocker.
- This exception applies to LIVE bookmaker count only. It does not relax freshness, odds floor,
  Value/EV, evidence, committee, Shadow Ledger, or human-review requirements below, and does not
  apply to PREMATCH (which keeps its own separate >=3-bookmaker gate).

## Mandatory LIVE execution quality
- Real Bet365 fixture.
- Exact market, selection, line when applicable, and period.
- Real Bet365 quote on the identical market identity (no peer-bookmaker quote required, per the Bookmakers exception above).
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
