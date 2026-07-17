# Football library coverage status

This document records only verifiable production state.

## Current implementation

- Governed football entity registry exists.
- Pick-library evidence joins only VERIFIED entities with provenance.
- Verified live radar now attaches `libraryEvidence` to every analyzed event.
- Scan output exposes `libraryCoverage` with joined candidates, unmatched candidates, matched entity count, matched types and blockers.
- Missing or invalid registry data never becomes evidence.

## Current population status

A global production snapshot has not yet been demonstrated. Coverage of all countries, major and minor competitions, players, coaches, referees, stadiums, injuries, lineups and weather must not be claimed until the runtime metrics prove it.

## Runtime proof required

The production watcher must show:

- `libraryCoverage.candidatesJoined > 0`
- `libraryCoverage.matchedEntityCount > 0`
- non-empty `libraryCoverage.matchedTypes`
- candidate-level `libraryEvidence.citations`

## Parallel operation

Library population runs independently from the live market watcher. It must not disable Bet365 verification, live statistics, committee vetoes, mandatory human review or dry-run safety.
