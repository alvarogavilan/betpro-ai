# Bet365 football raw mirror — production contract

Purpose: persist the exact Bet365 football market payloads returned by the configured Odds-API.io account before BetPro narrows them for pick modeling.

Production behavior:
- football only;
- live + pending events;
- bounded to 20 events per status/cycle by default;
- `/odds/multi` batches of at most 10 event IDs;
- raw Bet365 market names, selections, lines, team/player fields and prices are stored in `LIVE_KV` for 7 days;
- first HTTP 429 stops further requests in that cycle;
- no betting, publication, credential scraping or threshold changes;
- hourly PREMATCH cron schedules a background mirror refresh after the governed cycle;
- `POST /api/admin/bet365-mirror/run?limit=20` performs a protected bounded refresh;
- `GET /health/bet365-mirror` exposes only aggregate mirror health/counts;
- `GET /api/admin/bet365-mirror/event?eventId=...` reads the exact stored event payload for authenticated diagnostics.

Success is evidence-based: market coverage is whatever Odds-API.io actually returns for Bet365. Unknown markets are preserved rather than discarded. This module must never claim full Bet365 UI parity without a measured comparison against the real Bet365 surface.
