# BetPro AI — Production checkpoint after PR #714

Updated: 2026-07-26

## Authoritative state

- Repository: `alvarogavilan/betpro-ai`
- Branch: `main`
- Main SHA reviewed: `f0edd7df67e66ad2bf22a04211839f822b316ffa`
- Latest merged PR: `#714`
- Open PR requiring separate validation: `#711`
- GitHub, Cloudflare production, persisted state, protected observer evidence and real Telegram/X receipts remain the only sources of truth.

## Safety rules retained

- Bet365 remains mandatory.
- The normal lane requires Bet365 plus two distinct real bookmakers with complete fresh exact-market prices.
- Historical, sporting and market evidence remain mandatory.
- Probability, fair price, Value, committee vetoes, Shadow Ledger and human review remain mandatory.
- LIVE requires current statistics and fresh exact-market prices.
- Telegram delivery is not proven without real `messageId` and `chatId` from the private review destination.
- X publication is not proven without a provider-returned `postId`.
- Automatic betting and payments remain disabled.

## Confirmed changes since the previous handoff checkpoint

### PR #708 — API-Football intelligence configuration

The intelligence evidence join now uses the fixed public API-Football base URL when only `BETPRO_API_FOOTBALL_KEY` is configured. Production no longer requires a redundant URL secret before historical and sporting evidence can be requested.

### PR #709 and PR #710 — validation quality

The real team-scoped market normalizer path is covered by regression tests. The repository secret scanner excludes only its own deliberate fixtures and continues to detect real secrets.

### PR #712 — provider quota ownership

The scheduled GitHub Actions trigger was removed from `production-pick-truth-run.yml`. Cloudflare remains the only recurring executor allowed to consume provider quota. The workflow remains available for explicit manual diagnostics.

### PR #713 — bookmaker consensus identity

Bookmaker names are normalized so casing differences cannot fragment one bookmaker into multiple identities or prevent complete-market consensus from being counted correctly.

### PR #714 — First Pick Audit field paths

The read-only audit now checks the real canonical candidate fields:

- Bet365 verification from `odds.referenceBookmakerVerified` / `odds.verified`;
- evidence from `dossier.evidence`;
- discard blockers from `reasonCodes` / `blockedReasons`.

The audit no longer fabricates `BET365_QUOTE_REQUIRED` for a fully verified canonical pick and can surface real missing-evidence blockers. This is diagnostic accuracy only; no eligibility gate was weakened.

## Validation state

- PR #714 Cloudflare Preview succeeded for exact head SHA `e209caa86af32c62372b47e83e1cf6739b98a66d`.
- Preview build: `bf2e63e8-be59-4131-91f5-7c25138abf7a`.
- GitHub Actions run `30210630130`, job `89816125279`, ended before executable steps were created: `steps=null`, no logs and no artifacts.
- The infrastructure exception may only be used after exact-head independent validation, green Cloudflare Preview, documented evidence and mergeability confirmation. It must never hide an actionable test failure.

## Production observation

Direct reads attempted on 2026-07-26:

- `GET /api/operations/pick-status`
- `GET /api/marketing/x/status`

The `workers.dev` hostname did not resolve from the CTO execution network. This is not evidence of a Worker outage, but it prevents claiming current PREMATCH, LIVE, Telegram or X success.

The main bodies of issues `#249` and `#254` remain historical. They must not be treated as current production evidence. Issue `#492` still contains no verified real X `postId`.

## Exact current blockers

- PREMATCH: `POST_714_CURRENT_PRODUCTION_PICK_PAYLOAD_NOT_OBSERVED`
- LIVE: `POST_714_CURRENT_LIVE_PAYLOAD_NOT_OBSERVED`
- Shadow Ledger and Telegram: `PENDING_HUMAN_REVIEW_AND_PRIVATE_RECEIPT_NOT_VERIFIED`
- Combination: `TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED`
- X: `REAL_X_POST_ID_NOT_VERIFIED`

## Next verifiable step

Use the first current redacted production payload or protected observer artifact generated after PR #714. Correct only the earliest demonstrated failure among acquisition, fixture matching, exact Bet365 market, two-peer depth, current LIVE statistics, historical/sporting/market evidence, probability, Value, committee, Shadow Ledger, human-review state or private Telegram receipt.

Do not rotate another campaign, weaken gates, change providers speculatively, or claim a pick/publication without the required receipts.
