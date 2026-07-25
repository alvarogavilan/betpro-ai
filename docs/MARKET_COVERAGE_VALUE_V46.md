# Exact-market coverage and hybrid value v46

BetPro analyzes all normalized prematch market families exposed by the provider, including match result, goal lines, both teams to score, double chance, draw no bet, Asian and European handicaps, corner lines, card lines, team totals, shots, offsides, fouls, goalkeeper saves and player markets.

Automatic eligibility remains narrower and safety-gated. Player props, correct score, winning margin and other high-variance markets remain analysis-only. Double chance remains analysis-only until a non-overlapping probability model is used; its three selections are not mutually exclusive and must not be normalized like 1X2.

A decimal price is never rejected solely because it is 1.80. It is accepted only when the final independent probability produces positive expected value and positive edge at the exact Bet365 price, with fresh exact-identity quotes, complete peer coverage, sporting evidence, committee approval, Shadow Ledger and human review.

The v46 changes require full configured-bookmaker requests for each audit batch, report exact-identity peer coverage, and allow a bounded sporting probability model to update value only when sufficient recent evidence exists. Market consensus remains a required input and no safety threshold, bookmaker requirement or human-review rule is relaxed.
