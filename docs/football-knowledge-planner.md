# Football knowledge and ingestion planner

BetPro AI separates historical knowledge from current live evidence.

## Scores

- Historical Knowledge Score (HKS): seasons, fixtures, players, referees, lineups, statistics, injuries, odds and freshness.
- Live Context Score (LCS): clock, score, shots, shots on target, xG, dangerous attacks, possession, cards, substitutions, incidents and freshness.
- Data Quality Score (DQS): completeness, freshness, consistency and source reliability.
- Market Reliability Score (MRS): observed Bet365 coverage, market freshness, depth and traceable movement.

A low HKS is not an automatic live veto. Strong, fresh and reliable live evidence can compensate for limited historical depth. Weak live evidence remains a blocker even when historical knowledge is strong.

## Ingestion policy

The planner ranks work by:

1. verified Bet365 coverage;
2. minor-league opportunity;
3. missing high-value data;
4. current knowledge gap;
5. available historical request budget.

The planner never schedules more requests than the historical quota guard exposes. The operational reserve for prematch picks and live monitoring remains protected.

No planner decision can publish to Telegram or X, place bets, execute payments or bypass mandatory human review.
