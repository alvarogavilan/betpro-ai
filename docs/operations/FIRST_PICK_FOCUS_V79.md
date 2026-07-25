# First-pick focus v79

## Objective

Maximize the probability of completing one real Bet365-verified candidate instead of spreading bounded provider capacity across too many simultaneous LIVE fixtures.

## Production settings

- LIVE cadence remains every 15 minutes.
- LIVE scan limit: 12 prioritized fixtures.
- Bet365 query limit: 4 highest-priority fixtures.
- PREMATCH remains hourly at minute 07.
- Existing provider daily budgets remain unchanged.

The verified LIVE scanner already ranks targets using playable minute, match half, recommended markets, signal count and momentum. This change only concentrates bounded provider calls on the strongest targets.

## Immutable gates

Bet365, exact market identity, fresh LIVE statistics, historical/sporting/market evidence, probability, Value, committee vetoes and human review remain mandatory. Dry-run remains enabled. No automatic betting or payments are introduced.
