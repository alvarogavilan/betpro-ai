# Real pick publishability contract

Remote picks may reach human review only when all of these conditions hold:

- The event is live or starts within the next 24 hours.
- Live events include current statistics and a sporting thesis.
- Metrics come from `market_consensus_v1`, not fixture/demo values.
- A fresh, exact Bet365 quote exists for the same event, market and selection.
- The publication price is the Bet365 quote. A higher quote from another bookmaker is retained only as `bestAvailableOdd` and never substituted as the reference price.
- Remote picks do not expose demo CLV or demo Kelly values.
- Canonical selections such as `home` and `away` are rendered with real team names.
- Human approval remains mandatory. Telegram, X, betting and payments remain disabled.

Required blockers include:

- `OUTSIDE_SAME_DAY_WINDOW`
- `REFERENCE_BOOKMAKER_ODD_MISSING`
- `REFERENCE_BOOKMAKER_ODD_STALE`
- `REFERENCE_BOOKMAKER_ODD_INVALID`
- `LIVE_STATS_MISSING`
- `SPORTING_THESIS_MISSING`
