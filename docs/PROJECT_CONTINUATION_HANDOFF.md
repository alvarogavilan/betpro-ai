# BetPro AI — Project Continuation Handoff

Updated: 2026-08-31
Repository: `alvarogavilan/betpro-ai`
Branch: `main`

GitHub `main`, Cloudflare production, persisted KV state and real Telegram/X receipts are authoritative. Chat history is not.

## Mandatory policy — authoritative

- **Bet365 is the only bookmaker for BetPro**, PREMATCH and LIVE.
- No other bookmaker is required for consensus, may block a candidate, or should appear in a user-facing pick.
- **No reviewed or published pick may have Bet365 odds below 1.40.**
- **LIVE is always a single bet. LIVE combinations are forbidden.**
- Combinations, when PREMATCH is re-enabled, are PREMATCH-only and must use individually governed Bet365 legs.
- Exact fixture, market, selection, line, period and player/team identity where applicable are mandatory.
- LIVE requires current score/state/statistics and a fresh exact Bet365 quote; stale snapshots may never justify publication.
- Historical, sporting and market evidence are mandatory. The private warehouse may use up to 2,500 verified fixtures per team when available, with recent-form windows treated only as context.
- Probability, fair odds, edge, EV, risks and committee controls remain governed.
- Shadow Ledger precedes private review. Human review is mandatory.
- Automatic betting and payments remain disabled.
- Never invent odds, probabilities, statistics, history, news, receipts, post IDs or performance.

## LIVE operating model

- Fast global LIVE radar runs every minute and rotates across the entire current LIVE universe, including minor leagues.
- Deep governed LIVE cycles run at 10/25/40/55.
- Bet365 quote reuse is bounded to 45 seconds; publication/review revalidation requires a fresh exact quote and current fixture state.
- Player-prop scanning is LIVE-enabled and targets Bet365 individual markets with exact player + metric + line + selection + period identity.
- LIVE candidate selection may use deep historical calibration, but history may not bypass Bet365, minimum odds, edge/EV, freshness, evidence or committee gates.
- A candidate that changes score/state before publication must be recalculated; it must not be published from the stale state.

## PREMATCH

PREMATCH acquisition is currently isolated while LIVE is the P0 lane. When re-enabled it remains Bet365-only. Player markets should cover all individually identifiable Bet365 props supported by a governed model, including shots, shots on target, fouls committed/received, tackles, cards, goals, assists, goal-or-assist, saves and additional unambiguous player props as models become supported.

## Combinations

- PREMATCH only.
- LIVE legs are rejected.
- Each leg must be Bet365-verified, committee-approved and individually eligible.
- Each leg must have odds >= 1.40.
- Human review is mandatory.

## Historical intelligence and private warehouse

- Global breadth includes major and minor competitions; minor leagues are not deprioritized merely because they are obscure.
- Recent 10 matches are only a form window, never the full evidence base.
- Analytical windows: 10, 25, 50, 100, 250, 500, 1,000 and full available sample, capped at 2,500 verified fixtures per team for current analysis.
- H2H uses all available verified encounters and first-half splits where the market requires them.
- Backfill prioritizes at least the most recent 10 seasons where the provider exposes them and then continues through all available seasons.
- Daily refresh keeps current-season data moving forward.
- Do not claim the warehouse is the world's largest until measured coverage proves a defensible comparison.

## Telegram / X

- CEO Telegram review must be compact and understandable: exact bet, current score/minute, Bet365 price, Value, concise reason, relevant historical evidence and material risk only.
- Empty/undefined historical fields must not be shown.
- Approval buttons revalidate the stored candidate directly against the current fixture and exact Bet365 market; rotating radar state must not invalidate an otherwise valid stored candidate.
- X uses an adapted <=280-character post, not a truncated Telegram dossier, and revalidates immediately before publishing.
- Success requires real Telegram message/chat receipts or an X provider-returned post ID.

## Current production checkpoint

- Production policy deployment confirmed on commit `8a8b790e550e1f68df1de86367f18406f1d5ca8c`.
- Cloudflare Build ID: `74877539-6a9b-4343-9179-400d20bee254`.
- Cloudflare Version ID: `5ecd6d4b-8dc4-4e89-bb01-027a7270ec9a`.
- `BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS = Bet365`.
- `BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS = Bet365`.
- `BETPRO_GLOBAL_MIN_ODDS = 1.40` and `BETPRO_CEO_LIVE_MIN_ODDS = 1.40`.
- Automatic combination review is disabled while PREMATCH is isolated.
- Fast LIVE cron is `* * * * *` and rotates up to 20 current fixtures per minute.

## Next P0

1. Observe the current production LIVE radar/KV state.
2. Surface only real Bet365 candidates with odds >=1.40.
3. Keep LIVE single-only.
4. Continue expanding historical depth and minor-league coverage without stealing provider capacity from LIVE.
5. Do not claim a current pick unless exact current score, market and Bet365 quote are verified.