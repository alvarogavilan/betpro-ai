# BetPro AI — Production Checkpoint v68

Updated: 2026-07-25
Source of truth: GitHub `main`, Cloudflare production, persisted KV state and real Telegram/X receipts.

## Confirmed runtime

- `main` before this documentation change: `82b456049b180a9519f3d5f1c78a5030b97c4696` (merge of PR #665).
- Deployment marker: `ceo-house-live-schedule-v68-2026-07-25`.
- Governed one-time campaign: `2026-07-25-ceo-house-live-schedule-v68`.
- Cloudflare scheduled triggers: LIVE-capable runtime every 15 minutes plus complete prematch runs at 06:00, 12:00 and 19:00 UTC.
- PR #665 aligned the LIVE router with the deployed `*/15` trigger. Before that correction, the dedicated LIVE branch expected `*/2` and the real Cloudflare cron fell through to the generic scheduled path.
- GitHub Actions and observers must not consume provider quota. Cloudflare remains the automatic provider executor.
- The CEO Knowledge House now handles protected endpoint failures independently and shows visible loading, success and error states.

## Immutable pick requirements

No rule was weakened by v68:

- Bet365 is mandatory.
- The normal lane requires Bet365 plus two distinct real bookmakers with complete fresh quotes for the exact same family, selection, line and period.
- Historical, sporting and market evidence are mandatory.
- Probability, fair price, Value, risks and alternatives remain governed.
- Committee approval without veto is mandatory.
- Shadow Ledger precedes private Telegram review.
- Human review is mandatory.
- A Telegram delivery exists only with real `messageId` and `chatId` from the private review destination.
- A combination requires two independently eligible legs from distinct fixtures.
- Automatic betting and payments remain disabled.

## X truth standard

- OAuth must be complete.
- Readiness or queueing is not publication.
- A publication can be claimed only with a provider-returned `postId`.
- Followers, reach, engagement and growth must come from independently verified analytics; none may be inferred or invented.
- Pick content remains subject to human approval and prohibited-claim controls.

## Current verification boundary

The public read-only endpoints could not be resolved from the CTO execution network at this checkpoint:

- `/api/operations/pick-status`
- `/api/marketing/x/status`

That network limitation does not prove a Worker failure. It also does not provide evidence of a successful cycle.

No current evidence available in this checkpoint proves any of the following:

- a LIVE or prematch candidate reached `SHADOW_PENDING_HUMAN_REVIEW` or `PENDING_HUMAN_REVIEW`;
- a private Telegram review produced both real receipt identifiers;
- two distinct eligible legs exist for a combination;
- X returned a real `postId`;
- attributable growth occurred.

## Nearest blockers

- LIVE: `POST_665_V68_LIVE_ROUTE_RESULT_NOT_OBSERVED`.
- Prematch, Shadow Ledger and Telegram: `POST_665_V68_GOVERNED_SCAN_RESULT_NOT_OBSERVED`.
- Combination: `TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED`.
- X: `REAL_X_POST_ID_NOT_VERIFIED`.

## Next verifiable action

Use the first current production evidence generated after PR #665:

1. the persisted read-only pick status;
2. the persisted X status;
3. a protected observer artifact generated after `82b4560`;
4. a private Telegram `ESTADO EXACTO DE PICKS` report;
5. a real Telegram receipt reconciliation.

For LIVE, continue only from the first specific gap among catalog acquisition, fixture matching, Bet365 payload, current statistics, generated signals, quoted markets, exact Bet365 verification, Value, evidence or committee. For prematch, continue from the first blocker in the three-bookmaker or conservative independent-model lane. Do not rotate another campaign merely to generate activity.
