# BetPro self-sufficient clone research — 2026-09-10

Goal: make BetPro's internal clone/warehouse do the historical and preselection work itself, minimizing dependence on transient odds providers. This document does **not** authorize scraping bet365 or bypassing access controls. Exact current Bet365 price still requires a lawful current observation/source at final verification.

## External research incorporated

- StatsBomb/Hudl Open Data: free JSON competitions, matches, lineups, events and selected 360 data. Useful for building independent sporting priors and event-feature models without consuming paid odds quota.
- football-data.org: free tier exposes fixtures, schedules and standings for a bounded set of competitions. Useful as a redundant fixture/calendar source; not a Bet365 price source.
- Betfair Historical Data: timestamped exchange market history from 2015. Useful for market-movement research and calibration where licensing/terms permit; not a replacement for exact Bet365 current price.
- The Odds API historical endpoint: paid historical bookmaker snapshots from 2020 (5-minute snapshots from Sep 2022; additional markets from May 2023). This validates the value of persisting our own snapshots now, rather than allowing short-TTL mirrors to evaporate.
- bet365 Spain terms explicitly prohibit automated screen scraping/extraction and commercial exploitation of its website data. BetPro must not depend on prohibited scraping as its path to independence.

## Immediate repo findings

1. `bet365-football-raw-mirror.js` expires raw events after 7 days.
2. `bet365-multisport-raw-mirror.js` expires raw events after 7 days.
3. `bet365-multisport-opening-ledger.js` expires opening/movement state after 14 days.
4. `rapid-sports-history-warehouse.js` expires after 30 days and rebuilds from short-lived mirrors.
5. A concrete table-tennis key mismatch exists: the prematch mirror writes `table-tennis`, while the warehouse reads `table_tennis`, so the warehouse can silently miss real table-tennis mirror history.

## Architecture direction

- Keep provider-facing raw mirrors as short-lived operational caches.
- Promote compact, normalized, immutable observations into BetPro-owned historical memory before raw TTL expiry.
- Canonicalize sport identity centrally (`table-tennis` provider key -> `table_tennis` internal model key).
- Make preselection provider-independent: historical sporting evidence + our own model + prior market behaviour -> shortlist.
- Spend fresh Bet365 verification only on shortlisted candidates near human review.
- Never synthesize a current Bet365 quote from historical data. Freshness <=900s remains a hard final gate.

## Priority sequence

P0: fix table-tennis warehouse ingestion mismatch.
P1: cumulative durable compact history, bounded and deduplicated, so rebuilds do not erase old evidence.
P2: import legal/open football history (StatsBomb/Hudl first) into separate sporting-evidence tables, never mixed with bookmaker quote truth.
P3: train/calibrate shortlist rankers on settled internal history; use out-of-sample holdouts and preserve leakage guards.
P4: final exact Bet365 price observation only after shortlist; if unavailable, candidate remains WATCH_ONLY rather than fabricated.
