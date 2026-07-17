# Pick Evidence Library Integration

## Current state

The football knowledge entity registry and the knowledge scoring/planning modules exist, but the real pick execution path does not yet retrieve verified player, team and competition records from the governed library before committee evaluation.

## Required production contract

For each candidate fixture, the evidence join must retrieve only verified and provenance-complete records for:

- competition and season;
- home and away teams;
- expected or confirmed players and lineups when available;
- coaches, referees and stadium when relevant;
- recent and historical match context;
- injuries, suspensions and squad omissions;
- tactical and market-relevant context.

The resulting evidence bundle must expose citations, freshness and coverage. Missing library records must remain visible and may not be invented. Bet365, live statistics, market evidence, committee vetoes and human review remain mandatory.

## Immediate implementation order

1. Add a read-only repository adapter for verified football entities.
2. Join team, competition and player records by canonical IDs and aliases.
3. Attach a bounded cited historical evidence bundle to the contextual proposal.
4. Add committee diagnostics showing library records requested, joined and missing.
5. Validate with production watcher artifacts before claiming the library is active.
