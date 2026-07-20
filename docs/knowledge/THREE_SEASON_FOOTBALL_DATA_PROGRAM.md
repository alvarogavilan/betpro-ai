# BetPro AI — Three-Season Football Data Programme

## Objective

Maintain the broadest lawful, provenance-bound football knowledge possible for at least the latest two seasons and normally the latest three seasons, without allowing incomplete or unverified history to masquerade as pick evidence.

## Coverage

The canonical coverage contract includes:

- competitions, seasons, fixtures, results and standings;
- team form, goals, shots, expected goals when lawfully available, possession, corners, cards, set pieces, rest, travel and home/away splits;
- player appearances, starts, minutes, position, goals, assists, shots, chance creation, cards, substitutions and availability;
- coach tenure, formation choices, tactical shape, rotation and result splits;
- referee appointments, cards, fouls, penalties and competition/home-away splits;
- match events, statistics, lineups, formations, substitutions, officials, venue and weather context;
- confirmed lineups, bench, formation and changes from the previous match;
- injuries, suspensions, expected return and source confidence;
- stadium surface, dimensions, altitude, capacity and weather profile.

## Season policy

- Target: latest three distinct competition seasons.
- Minimum for historical evidence: two seasons where the competition/provider supports them.
- Up to five seasons may be retained for research and backtesting, but the standard operational view remains three.
- Season identity is competition-specific; the system never assumes that all leagues share the same calendar.

## Evidence policy

A seasonal statistic may influence a pick only when:

1. entity, domain and season are canonical;
2. metrics and sample size are recorded;
3. source identity, URL, retrieval time and licence are present;
4. verification state is `VERIFIED`;
5. the record is within the configured freshness window;
6. the requested season belongs to the current evidence window;
7. unresolved conflicts are zero or explicitly handled by the committee.

Missing data produces a named blocker. It never becomes a zero, an average or a fabricated estimate unless a separate model feature explicitly declares and validates imputation.

## Completeness

For each entity/domain/season the coverage report records expected count, verified count, completion ratio, provenance completeness, newest observation and conflicts. A required evidence job is ready only when at least two seasons reach 90% verified completeness with provenance and no unresolved conflicts.

## Ingestion order

1. competitions and seasons;
2. teams and fixtures;
3. match events and statistics;
4. players and lineups;
5. injuries and suspensions;
6. referees and coaches;
7. stadium and environmental context;
8. derived features, only after the underlying records are verified.

## Safety

This programme does not change pick thresholds, Bet365 requirements, committee vetoes, live-statistics requirements or human approval. Historical breadth strengthens evidence; it never bypasses current verified information.