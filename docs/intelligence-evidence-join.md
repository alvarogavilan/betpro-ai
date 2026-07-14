# Intelligence Evidence Join

The remote prematch pipeline enriches each Bet365-joined market opportunity with real API-Football evidence before committee review.

For the exact fixture, matched by normalized home/away teams and kickoff within ten minutes, the module retrieves:

- recent completed fixtures for both teams;
- completed head-to-head fixtures;
- scheduled fixture identity, league, venue and referee when available;
- observable market consensus and the validated Bet365 reference.

It builds `historicalContext`, `sportingAnalysis`, `marketAnalysis`, `sportingThesis` and explicit `risks`. Missing or unmatched API-Football data remains fail-closed and the existing committee vetoes are unchanged.

The join runs only in the remote dry-run pipeline after the mandatory Bet365 reference join and before `buildMatchDossier()`. X, Telegram, payments and betting remain disabled, and human review remains mandatory.