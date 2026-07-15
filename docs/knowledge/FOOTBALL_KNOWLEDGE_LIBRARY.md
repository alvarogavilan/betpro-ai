# Football Knowledge Library

## Purpose

Provide traceable historical evidence for teams, players and head-to-head analysis before any pick can be approved.

## Covered evidence

- Team identity, country and competitions.
- Match history and exact fixture identity.
- Wins, draws, losses and goals.
- Corners, yellow cards and red cards.
- Shots and shots on target when supplied.
- Player appearances, starts, minutes, goals, assists, shots, cards and injury status.
- Head-to-head totals and per-match averages.

## Evidence contract

Every accepted match and player record must include:

- provider;
- provider reference;
- observation timestamp;
- explicit licence confirmation.

Records without complete provenance are rejected and cannot contribute to totals, averages, sporting theses or committee approval.

## Fail-closed rules

- No verified matches means no team profile.
- No verified meetings means no head-to-head claim.
- Incomplete mandatory match statistics are rejected.
- Unlicensed or untraceable data is rejected.
- Rejected records are exposed for audit and never silently included.
- Historical evidence can support a thesis but cannot approve a pick by itself.
- Bet365 verification, live statistics when applicable, committee vetoes and human review remain mandatory.

## Next ingestion stages

1. Canonical competition, season, team and player registries.
2. Provider adapters for licensed historical fixtures, lineups, events and statistics.
3. Incremental KV backfill with immutable source references.
4. Query endpoints for team, player and head-to-head dossiers.
5. Evidence joins into proposal generation and committee review.
6. Coverage certification by competition, season and statistic family.
