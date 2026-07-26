# BetPro AI — Production checkpoint v91

Updated: 2026-07-26

## Authoritative state

- Repository: `alvarogavilan/betpro-ai`
- Branch: `main`
- Current merge: `cea7bcb3b27f9f2077a059cf0eac84a545d19c20`
- Latest functional change: PR `#706`
- Runtime checkpoint: v91
- Open pull requests at checkpoint start: none

GitHub `main`, Cloudflare production, persisted KV state, protected observer evidence and real Telegram/X receipts remain the only sources of truth.

## Functional change confirmed in v91

PR `#706` corrected exact market identity for non-team-scoped markets. A complete 1X2 `match_winner` market no longer fragments into separate identities merely because its selections are `home`, `draw` and `away`.

The `team` dimension remains mandatory only for market families that are genuinely team-scoped. The `player` dimension remains mandatory only for player markets. Family, selection, line, period and every applicable scope remain exact.

This correction permits one bookmaker to prove a complete 1X2 market and allows the normal consensus lane to measure Bet365 plus two distinct real bookmakers without relaxing any requirement.

## Validation already recorded for PR #706

- Exact-head Cloudflare Preview was green.
- Preview build: `6636df6f-f26f-4032-b573-7f577dae8e45`.
- GitHub Actions run `30204364970`, job `89799746339`, ended before creating executable steps (`steps=null`) and produced no actionable logs.
- The infrastructure exception was documented before merge after independent validation and mergeability confirmation.

## Immutable safety and quality rules

- Bet365 remains mandatory.
- The normal lane requires Bet365 plus two distinct real bookmakers with complete, fresh, exactly matching quotes.
- PREMATCH kickoff remains limited to the next 24 hours.
- LIVE requires current statistics and fresh exact Bet365 quotes.
- Historical, sporting and market evidence remain mandatory.
- Probability, fair price, Value, thesis, risks and alternatives remain governed.
- Committee vetoes remain real.
- Shadow Ledger precedes private review.
- `PENDING_HUMAN_REVIEW` or `SHADOW_PENDING_HUMAN_REVIEW` must be explicitly proven.
- Telegram delivery is not valid without real private `messageId` and `chatId` receipts.
- X publication is not valid without a provider-returned `postId`.
- Automatic betting and payments remain disabled.
- Dry-run and mandatory human review remain active.

## Current production evidence

The public read-only endpoints could not be resolved from the CTO execution network at this checkpoint:

- `GET /api/operations/pick-status`
- `GET /api/marketing/x/status`

Issues `#249` and `#254` still expose historical watcher bodies. They are not proof of the first production cycle after PR `#706`. No workflow run is currently associated with the merge SHA through the available commit-run relation.

No current evidence proves:

- complete fresh Bet365 plus two-peer depth after the v91 identity correction;
- an eligible LIVE or PREMATCH candidate;
- Shadow Ledger eligibility;
- `PENDING_HUMAN_REVIEW`;
- a real private Telegram `messageId` and `chatId`;
- two eligible records from distinct fixtures for a combination;
- an X `postId` or attributable growth.

## Exact blockers

- PREMATCH: `POST_706_V91_PREMATCH_MARKET_DEPTH_RESULT_NOT_OBSERVED`
- LIVE: `CURRENT_LIVE_PRODUCTION_PAYLOAD_NOT_OBSERVED`
- Shadow Ledger and Telegram: `PENDING_HUMAN_REVIEW_AND_PRIVATE_RECEIPT_NOT_VERIFIED`
- Combination: `TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED`
- X: `REAL_X_POST_ID_NOT_VERIFIED`

## Next verifiable step

Observe the first current Cloudflare cycle after PR `#706`. For PREMATCH, inspect whether exact complete-bookmaker depth now advances for `match_winner`; then continue only from the earliest proven blocker among Bet365 freshness, two-peer completeness, evidence, probability, Value, committee, Shadow Ledger, human review and Telegram receipt.

For LIVE, continue only from a current payload and its earliest proven gap among acquisition, catalogue, fixture matching, Bet365 payload, current statistics, generated signals, exact quoted market, Value, committee, Shadow Ledger and human review.

Do not rotate providers, weaken freshness, loosen exact market identity, alter Value or committee thresholds, or claim delivery/publication merely to create activity.
