# BetPro AI — Production Checkpoint v90

Updated: 2026-07-26

## Authoritative state

- Repository: `alvarogavilan/betpro-ai`
- Branch: `main`
- Main tip reviewed: `469cdf57078ae4eeec4bea486bb9ef2afc6bcb99`
- Latest governed production campaign: `2026-07-26-post-evidence-fixes-governed-scan-v90`
- Cloudflare remains the only recurring executor allowed to consume provider quotas.
- GitHub observers and documentation work must execute zero provider requests.

## Confirmed progress after checkpoint v89

### PR #725 — evidence fixture matching

Production showed eight scheduler events, four accepted prematch opportunities and zero governed candidates. The first reproduced rejection occurred in the intelligence evidence join: common provider abbreviations such as `Man City` did not match API-Football's official `Manchester City` name even when date and kickoff identified the same fixture.

PR #725 extends the existing verified alias mechanism for a bounded set of common club-name equivalents and proves the real feed pipeline can join historical and sporting evidence and produce governed candidates. It does not relax fixture identity, home/away orientation, Bet365, freshness, Value or committee gates.

### PR #727 — current-team-news preservation

A real prematch candidate then reached the private-review handoff with `picksReadyForReview: 1` and `bestPickPresent: true`, but Shadow Ledger rejected it because the handoff did not read the canonical `dossier.evidence.currentTeamNews` field.

PR #727 preserves a complete verified current-team-news dossier through the canonical proposal and includes it in the immutable evidence hash. Missing or incomplete news remains blocked by the existing strict Shadow Ledger rules.

### PR #728 — governed v90 campaign

PR #728 rotates only the runtime/deployment identity and one-time governed scan version so production receives at most three clean attempts after both evidence-path fixes. Cloudflare Preview for exact head `d943016740fb15f76a520ccec45e4e040001a31e` was green with build `fdde0b34-f393-414a-a8a3-1451cdad22fd`.

Two direct coordination-placeholder commits were subsequently added and removed; they leave no persistent runtime or policy change.

## Immutable rules

- Bet365 is mandatory.
- The normal lane requires Bet365 plus two distinct real bookmakers with complete fresh exact-market quotes.
- PREMATCH must be within 24 hours.
- LIVE requires current statistics and fresh exact market identity.
- Historical, sporting, market and verified last-minute evidence remain mandatory.
- Probability, fair price, Value, entry price, risks and alternatives remain governed.
- Committee vetoes remain real.
- Shadow Ledger must precede private Telegram review.
- Human review is mandatory.
- A real private delivery requires provider-returned `messageId` and `chatId`.
- A combination requires two eligible records from distinct fixtures.
- A real X publication requires complete OAuth, governed truthful content and a provider-returned `postId`.
- Automatic betting and payments remain disabled.

## Current production evidence

Production has demonstrated materially more progress than checkpoint v89:

- PREMATCH acquisition returned current events.
- Four market opportunities were accepted.
- After the fixture-alias correction, one real candidate reached the private-review handoff.
- The next demonstrated rejection was the canonical current-team-news field loss at the Shadow Ledger boundary.
- That field-loss defect is corrected in PR #727.

The first post-#728 v90 result has not yet been independently observed in a current public payload, protected observer artifact or real private Telegram receipt from this execution environment.

The main bodies of issues #249 and #254 remain historical and must not be treated as current v90 evidence. Direct reads of the public Workers endpoints were not available from this execution network. This does not prove a Worker outage and does not prove campaign success.

No current production evidence yet verifies:

- an eligible record persisted as `SHADOW_PENDING_HUMAN_REVIEW` after PR #727;
- a real private Telegram `messageId` and `chatId`;
- two eligible distinct picks for a combination;
- an X `postId` or attributable growth.

## Nearest blockers

- PREMATCH: `POST_728_V90_SHADOW_LEDGER_AND_PRIVATE_REVIEW_RESULT_NOT_OBSERVED`
- LIVE: `CURRENT_V90_LIVE_RESULT_NOT_OBSERVED`
- Shadow Ledger and Telegram: `REAL_PRIVATE_REVIEW_RECEIPT_NOT_VERIFIED`
- Combination: `TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED`
- X: `REAL_X_POST_ID_NOT_VERIFIED`

## Next verifiable step

Inspect the first current redacted `/api/operations/pick-status` payload, protected observer artifact or private-review reconciler result generated after PR #728.

For PREMATCH, verify in order:

1. current-team-news evidence survives into the canonical proposal;
2. Shadow Ledger accepts and persists the candidate;
3. state becomes `SHADOW_PENDING_HUMAN_REVIEW` or `PENDING_HUMAN_REVIEW`;
4. the private Telegram destination returns real `messageId` and `chatId`;
5. those receipt fields persist and reconcile idempotently.

For LIVE, continue only from the earliest demonstrated gap among shared API-Football backpressure, fixture acquisition, Bet365 matching, current statistics, exact quoted market, evidence, Value, committee, Shadow Ledger and private review.

Do not rotate another campaign, weaken any gate, change providers speculatively or declare success without the required production evidence.
