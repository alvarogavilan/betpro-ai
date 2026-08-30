# BetPro Private Football Warehouse v3

Private internal intelligence store for BetPro LIVE. It is not a public data API.

## Runtime priority

1. LIVE scan and governed pick pipeline.
2. Human review / settlement work already scheduled by BetPro.
3. Private warehouse backfill only after the LIVE cycle settles.

The warehouse must never delay Bet365 LIVE acquisition, current-match statistics or pick review.

## Materialized data

- Competitions, seasons, fixtures and results.
- Team history and head-to-head.
- Referees, stadium/venue identity and city.
- Events, lineups, team match statistics and player match statistics where provider coverage exists.
- Player-season profiles and statistics.
- Current squads and transfer history.
- Verified lineups, absences, suspensions, coach and formation context already acquired by BetPro.
- Stadium geospatial, elevation, climate and weather context when sourced from governed datasets.
- Source provenance and coverage metadata so missing data is never treated as zero.

## Rights boundary

Free-to-view does not mean bulk-copyable. Sofascore and Flashscore/Livesport are explicitly blocked from automated extraction without permission. Open/CC0 and licensed sources are catalogued separately. Copyrighted reports/videos are stored as links, metadata and BetPro-authored hypotheses/notes, not wholesale copied content.

## Research gate

Every external research insight must flow through:

SOURCE → HYPOTHESIS → FORMALIZE → BACKTEST → HOLDOUT → PROSPECTIVE → ACCEPT_OR_REJECT

No video, article or anecdote can directly approve a pick.
