# Bet365-guided football discovery

When The Odds API active discovery is enabled and `BETPRO_ODDS_API_IO_KEY` is configured, BetPro AI first reads the eligible Bet365 football events inside the strict 24-hour prematch window.

The free The Odds API sports and events endpoints are then scanned, and competitions with exact fixture overlap are prioritized before any paid odds request is made. Fixture overlap requires normalized home and away teams in the same order and kickoff times within 10 minutes.

If no overlap is found, discovery remains fail-safe and falls back to the previous bounded active-football selection. Bet365 remains mandatory at the committee stage; no fuzzy fixture join, publication, messaging, payment, or betting side effect is introduced.

Discovery metrics include:

- `targetEvents`
- `overlappingSports`
- `overlappingEvents`
- `guidedByBet365`
- `selectedSportKeys`
