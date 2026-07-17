# Football Knowledge Entity Model

This model defines the minimum auditable structure for long-lived football knowledge. It complements, but never replaces, current provider evidence.

## Shared provenance envelope

Every entity and relationship must include:
- `sourceId` and canonical source URL or provider reference;
- `retrievedAt`;
- `effectiveFrom` and optional `effectiveTo`;
- `confidence` from 0 to 1;
- `verificationStatus`;
- `contentHash` or provider version;
- `lastValidatedAt`;
- conflict and supersession references.

## Competition

- stable internal ID;
- official names and aliases;
- country and confederation;
- format, stage and season rules;
- schedule and timezone policy;
- promotion, relegation and tie-break rules;
- data coverage and provider mappings.

## Team

- stable internal ID and provider IDs;
- official name, aliases and historical names;
- competition participation by effective period;
- venue and travel context;
- current squad snapshot;
- coach history;
- tactical identity timeline;
- availability and reliability coverage.

## Player

- stable internal ID and provider IDs;
- identity aliases;
- position and role timeline;
- team membership periods;
- appearances, minutes and availability;
- event and performance features;
- injury and suspension facts only when sourced;
- tactical relationships and replacement context.

## Coach

- employment timeline;
- preferred structures and role patterns;
- substitution and game-state tendencies;
- verified tactical changes;
- evidence freshness.

## Referee

- appointments;
- competition coverage;
- cards, penalties, fouls and advantage tendencies with sample sizes;
- home/away and match-state splits only when statistically defensible;
- VAR role and officiating team where available;
- recency and competition-normalized baselines.

## Venue

- location, surface and dimensions where officially available;
- altitude and environmental context;
- team tenancy periods;
- travel-distance relationships;
- timezone and local kickoff context.

## Match and lineup

- competition, season and stage;
- kickoff and status timeline;
- team orientation;
- confirmed lineup and formation snapshots;
- substitutions and incidents;
- provider evidence references;
- Bet365 market references when used in a candidate.

## Tactical concept graph

Represent concepts such as press height, buildup shape, width, rest defence, transition speed and set-piece structure as versioned relationships. Each tactical assertion requires match examples or an explicit analytical source.

## Reliability rules

- Never infer identity from a single ambiguous alias.
- Never treat stale squad or coach data as current.
- Never convert correlation into a causal claim.
- Record sample size and uncertainty for referee, player and team tendencies.
- Current verified live and prematch evidence overrides historical profiles.
