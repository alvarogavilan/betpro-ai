# Batch third-bookmaker recovery v103

The production PREMATCH feed calls `fetchOddsApiIoConsensusBatch()` from the resilient Bet365 adapter. The selected-roster cross-provider recovery was previously installed only around `fetchOddsApiIoConsensusFeed()`, so the real batch path could return Bet365 plus one peer and be rejected as `insufficient_bookmakers` before API-Football third-bookmaker recovery ran.

v103 connects the already-governed selected-roster recovery directly to the resilient batch path. Bet365 remains mandatory, three distinct canonical bookmakers remain mandatory, the 900-second quote freshness limit remains unchanged, and exact market/period/line/team/player identity remains unchanged. The legacy resilient path remains a fallback only when the account roster cannot be established.
