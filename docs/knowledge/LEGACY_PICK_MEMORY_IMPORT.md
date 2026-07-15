# Legacy pick memory recovery

BetPro AI can recover graded operational history from the former Smart Money Pro v8.5 Worker without treating that history as certified sporting evidence.

## Confirmed legacy sources

- `telegramLog`: published or graded picks.
- `forecastlog`: generated candidates and forecasts.
- Legacy dimensions: league, market family, odds bucket, minute bucket, result, ROI, units and losing streak.

## Import rules

Only resolved rows with fixture identity, league, market and valid odds are accepted. Duplicate records are removed. Invalid rows remain visible in the rejection summary.

Imported records are stored under `betpro:legacy:pick-memory:*` and are permanently marked:

- `LEGACY_PERFORMANCE_MEMORY_ONLY`
- `certifiedSportingEvidence: false`
- `canApprovePick: false`

They may support retrospective analysis, blacklist discovery, calibration research and identification of historically weak segments. They may not establish team or player facts, approve a current pick, replace Bet365, replace live statistics or bypass the committee and human review.

## Operational extraction

The legacy KV values must be exported from the old Worker namespace and supplied to the importer as `telegramLog` and `forecastlog`. Secrets, provider credentials, public proxies and old publication controls must never be copied.