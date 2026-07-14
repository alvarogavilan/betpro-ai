# The Odds API football catalog

The remote prematch radar queries a bounded catalog of football competitions instead of a single sport key.

Safety constraints:

- maximum prematch window: 24 hours;
- five sport requests by default, hard-capped at eight;
- configured sport key remains first;
- duplicate events are removed by provider event ID;
- partial competition failures are recorded and tolerated;
- complete catalog failure remains fail-closed;
- Bet365 coverage, API-Football evidence, committee vetoes and human review remain mandatory.

Optional runtime controls:

- `BETPRO_THE_ODDS_API_SPORT_KEYS`: comma-separated `soccer_*` keys;
- `BETPRO_THE_ODDS_API_MAX_SPORT_REQUESTS`: integer from 1 to 8.
