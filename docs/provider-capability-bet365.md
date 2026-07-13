# Bet365 provider capability gate

Bet365 remains a mandatory reference bookmaker for every real football pick.

The current The Odds API integration is useful for market consensus and freshness checks, but its published bookmaker coverage does not provide Bet365 for UK/EU football. Bet365 Australia is listed separately and has limited paid-plan coverage for AFL and NRL, so it cannot satisfy the football reference-bookmaker requirement.

Operational consequence:

- The Odds API may generate valid market-consensus candidates.
- Those candidates must remain blocked when no fresh Bet365 quote is present.
- API-Football remains a sporting/live intelligence source and is not treated as the Bet365 reference odds source.
- A dedicated Bet365-capable market source must be integrated before a remote football pick can reach `PENDING_HUMAN_REVIEW`.
- No fallback bookmaker may substitute Bet365 automatically.

Required integration contract:

1. Return the canonical event identity, kickoff and market selection.
2. Return a fresh Bet365 decimal quote with its source timestamp.
3. Preserve the maximum 24-hour prematch window.
4. Join sporting, historical and market evidence before committee evaluation.
5. Keep the committee vetoes and human review mandatory.
6. Keep publishing, payments and betting execution disabled.
