# The Odds API active-football discovery

The remote prematch pipeline must not depend on a fixed seasonal league such as `soccer_epl`.

For The Odds API, BetPro AI now:

1. Lists active sports.
2. Keeps only non-outright soccer competitions.
3. Reads upcoming event schedules and keeps kickoffs inside the next 24 hours.
4. Requests paid odds only for a bounded number of competitions that actually contain eligible events.
5. Normalizes only football events inside the same 24-hour window.

Default limits:

- Active football competitions scanned: 24 (maximum configurable value: 40).
- Competitions with paid odds requested: 3 (maximum configurable value: 5).

Environment overrides:

- `BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT`
- `BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT`

Bet365 remains a separate mandatory reference source. Event IDs are never trusted across providers. Publishing, Telegram, payments and automatic betting remain disabled.
