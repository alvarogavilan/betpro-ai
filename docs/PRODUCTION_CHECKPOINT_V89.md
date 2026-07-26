# BetPro AI — Production Checkpoint v89

Updated: 2026-07-26

## Authoritative state

- Repository: `alvarogavilan/betpro-ai`
- Branch: `main`
- Main tip at checkpoint: `53a8ad978af447b7df5a70c18e6cd3bde3a5852e`
- Latest deployment campaign: `2026-07-26-post-backpressure-governed-scan-v89`
- Cloudflare remains the only recurring executor allowed to consume provider quotas.
- GitHub observers and documentation changes must perform zero provider requests.

## Changes confirmed after the previous handoff checkpoint

### PR #721 — shared API-Football backpressure for LIVE

The LIVE radar now routes both `/fixtures?live=all` and each `/fixtures/statistics` request through the existing shared API-Football backpressure contract. This prevents a single LIVE cycle from bypassing shared per-minute state while preserving response quota diagnostics, cache reuse, stale fallback and safe partial results.

### PR #722 — shared backpressure for matched LIVE statistics

Matched-fixture statistics recovery now uses the same shared API-Football backpressure contract. The initial LIVE acquisition path and the later matched-statistics path therefore no longer compete outside the same governed rate state.

### PR #723 — governed v89 production campaign

The deployment identity and one-time governed scan version were rotated only to launch a fresh production campaign after the backpressure corrections. The campaign remains limited to three attempts.

Cloudflare Preview for exact head `974f9ab9a707e1e2c05d39ec1751e9b6959101ad` was green with build `8a46b877-6f71-4130-841c-7433bbc430c8` before merge.

GitHub Actions run `30217084496`, job `89833064408`, failed before creating executable steps (`steps=null`) and produced no artifacts. This is infrastructure evidence only; it is not evidence that functional tests failed or passed.

## Immutable pick rules

- Bet365 is mandatory.
- The normal lane requires Bet365 plus two distinct real bookmakers with complete fresh exact quotes.
- PREMATCH must be within 24 hours.
- LIVE requires current statistics and fresh exact market identity.
- Historical, sporting and market evidence are mandatory.
- Probability, fair price, Value, risks and alternatives remain governed.
- Committee vetoes remain real.
- Shadow Ledger must precede private Telegram review.
- Human review is mandatory.
- A real private delivery requires provider-returned `messageId` and `chatId`.
- A combination requires two eligible records from distinct fixtures.
- A real X publication requires complete OAuth, governed truthful content and a provider-returned `postId`.
- Automatic betting and payments remain disabled.

## Production evidence status

The public read-only endpoints could not be resolved from the CTO execution network at this checkpoint:

- `/api/operations/pick-status`
- `/api/marketing/x/status`

This does not prove a Worker outage. It also does not provide evidence of a successful v89 cycle.

No current production evidence verifies:

- a PREMATCH or LIVE candidate reaching `PENDING_HUMAN_REVIEW` or `SHADOW_PENDING_HUMAN_REVIEW`;
- an eligible Shadow Ledger record;
- a real private Telegram `messageId` and `chatId`;
- two eligible distinct picks for a combination;
- an X `postId` or attributable growth.

## Nearest blockers

- PREMATCH: `POST_723_V89_PREMATCH_RESULT_NOT_OBSERVED`
- LIVE: `POST_723_V89_SHARED_BACKPRESSURE_RESULT_NOT_OBSERVED`
- Shadow Ledger and Telegram: `REAL_PENDING_REVIEW_AND_PRIVATE_RECEIPT_NOT_VERIFIED`
- Combination: `TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED`
- X: `REAL_X_POST_ID_NOT_VERIFIED`

## Next verifiable step

Inspect the first current redacted production payload, observer artifact or exact private-status receipt generated after PR #723. For LIVE, verify first whether shared backpressure is active in both fixture acquisition and matched-statistics recovery, then continue only from the earliest demonstrated gap among acquisition, matching, fresh Bet365 payload, current statistics, exact quoted market, evidence, probability, Value, committee, Shadow Ledger and human review.

Do not rotate another campaign or weaken Bet365, freshness, exact market identity, evidence, Value or committee rules merely to generate activity.