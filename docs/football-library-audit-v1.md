# BetPro AI — Persistent Football Library Audit v1

## Confirmed current state

- Cloudflare configuration declares `LIVE_KV`.
- The legacy memory service previously read only `BETPRO_MEMORY`, so it could silently return empty lists when that binding was absent.
- Feed audit entries are stored under `feed:audit:*` with a 30-day TTL; they are operational logs, not a permanent historical library.
- The current market pipeline preserves observable bookmaker quotes for the active event, but does not yet provide a multi-season queryable archive.
- The match dossier consumes historical context when supplied, but does not itself backfill or persist that context.

## Foundation delivered in this branch

- `BETPRO_MEMORY` remains supported for compatibility.
- `LIVE_KV` is the safe fallback used by the persistent library.
- Canonical, provider-traceable entities with stable keys.
- Idempotent upsert and secondary indexes.
- Minimum baseline of two distinct seasons before historical readiness.
- Match profile query returning both teams' fixtures and H2H.
- Coverage counters and explicit incomplete-baseline blocker.

## Canonical entity catalogue

- competition
- season
- team
- fixture
- player
- coach
- referee
- lineup
- injury
- suspension
- standing
- statistic
- odds
- prediction
- review
- observation

Each entity records provider, provider identifier, season, competition, fetch time, observation time, quality, freshness, aliases and domain data.

## Initial backfill policy

1. Every priority competition must target at least the current season and the immediately preceding season.
2. More seasons are desirable whenever the provider plan and endpoint coverage allow it.
3. Finished fixtures are immutable by identity but may receive richer observations later.
4. Players, coaches and referees must be linked to fixtures through canonical IDs.
5. Lineups, injuries and suspensions are observations with timestamps; they must not overwrite older historical states.
6. Odds must be stored as timestamped snapshots, never only as the latest price.
7. Predictions and committee decisions must be preserved and later joined to final results for evaluation.
8. Backfill must be resumable, rate-limit aware and idempotent.

## Required next integration work

- API-Football adapters for seasons, fixtures, statistics, lineups, players, injuries, standings, coaches and available referee data.
- Backfill cursor and per-competition progress keys.
- Daily incremental refresh and live observations.
- Admin-only coverage/readiness endpoints.
- Match dossier enrichment from `getMatchHistoricalProfile`.
- Post-match settlement and prediction review records.

## Safety

This work does not enable Telegram, X, real betting or payments. Historical readiness cannot by itself publish a pick; human review and all existing committee vetoes remain mandatory.
