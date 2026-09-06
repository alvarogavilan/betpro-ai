# Bet365 Coverage Benchmark

Purpose: measure whether BetPro's provider feed reproduces the real Bet365 market surface closely enough to act as the primary market truth layer.

## Golden fixture evidence — Botafogo vs Palmeiras (Brazil Serie A, 2026-09-06)

Observed manually in Bet365 UI by the owner. The provider feed must be tested against these families and exact sub-market identities rather than only generic 1X2/totals.

Required observed families include at least:

- team_shots_on_target
- match_shots_on_target
- team_shots
- match_shots
- player_shots_on_target
- total_corners
- first_half_corners
- second_half_corners
- asian_corners
- first_half_asian_corners
- first_to_n_corners
- total_cards
- player_to_be_carded
- player_red_card
- next_10_minutes_goal
- next_10_minutes_corner
- next_10_minutes_card
- result_at_minute
- first_goal_method

Examples visible in the reference UI included:
- Botafogo team shots on target O/U 5.5
- Botafogo team shots O/U 14.5
- first-half corners O/Exact/U 4
- Asian corners line 10
- first to 3/5/7/9 corners
- next 10 minutes (10:00-19:59): goal/corner/card O/U 0.5
- first-goal method: shot/header/penalty/free kick/own goal/no first goal
- result at 10:00, 20:00, 30:00, 40:00
- player shots on target ladders (1+, 2+, 3+, etc.)

## Acceptance rule

A provider may not be described as `BET365_FULL_COVERAGE` from marketing claims alone.

For every benchmark fixture BetPro must persist:
- raw market names received
- normalized family
- exact period
- team identity where scoped
- player identity where scoped
- line
- selection
- decimal odd
- provider timestamp
- sequence id when streaming

Coverage metrics:
- expected_reference_families
- observed_provider_families
- family_coverage_pct
- team_scoped_coverage_pct
- player_prop_coverage_pct
- exact_identity_failures
- unsupported_reference_families
- stale_quotes
- sequence_gaps

Classification:
- `PARITY_HIGH`: >=90% of manually verified reference families, zero exact-identity failures on observed team/player markets.
- `PARITY_PARTIAL`: 60-89%.
- `PARITY_LOW`: <60%.
- `UNMEASURED`: no real benchmark payload yet.

No missing family may be silently treated as unavailable on Bet365. It must be labelled `PROVIDER_COVERAGE_UNKNOWN_OR_MISSING`.

## Provider trial strategy

1. Test the existing Odds-API.io key first with zero new spend.
2. Use its free/trial entitlement where available to compare REST and WebSocket output against a live golden fixture.
3. Do not buy any upgrade until a real benchmark report shows which reference families are present/missing.
4. If parity is insufficient, benchmark alternative licensed data providers with the same golden-family checklist.
5. No Bet365 account credentials, browser scraping, bypassing access controls or automated betting.
