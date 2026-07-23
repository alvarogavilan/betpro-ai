# Prematch provider fallback v42

Production evidence on 2026-07-24 showed a real Bet365 catalog but a terminal `THE_ODDS_API_AUTH_OR_PLAN_BLOCKED` before any event was examined.

The v42 audit keeps the rolling next-24-hour Bet365 catalog and acquires peer quotes in this order:

1. The Odds API regional football feed.
2. API-Football official prematch odds as a bounded secondary peer feed.
3. Odds-API.io multi-bookmaker consensus only for fixtures still missing two complete peers.
4. Bet365-only reference retrieval for fixtures already carrying two complete peers.

A fixture is accepted only when Bet365 and at least two distinct real bookmakers provide complete, fresh quotes for the same governed market, selection, line and period. The fallback does not change freshness, market governance, evidence, Value, committee vetoes, Shadow Ledger, human review, dry-run, betting or payment controls.
