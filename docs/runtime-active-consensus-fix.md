# Runtime active consensus regression fix

The runtime must not scan raw Bet365 catalog rows as consensus candidates because those rows do not contain peer-bookmaker odds. It now maps active The Odds API fixtures to matching Bet365 catalog IDs, preserving exact home/away orientation and the existing ten-minute kickoff tolerance, then requests Bet365 only for those covered fixtures.

The merged event retains the active provider event identity and peer odds while adding the mandatory Bet365 quotes. No safety, publishing, betting, payment, prematch, committee, human-review or dry-run rules are changed.
