# Operational validation trigger — v99

MUST NOT MERGE.

Trigger one exact-main production validation for `23d170df8ac08735807f8abd196da6273cbb13d6` after PR #984 and the bounded v99 campaign.

Purpose: obtain persisted production truth for `apiFootballThirdSourceAttemptLimit`, actual third-source attempts/bookmakers, PREMATCH nearest blocker, LIVE status, Shadow Ledger, PENDING_HUMAN_REVIEW and private Telegram receipt.

No application logic or quality/safety thresholds are changed. Bet365 remains mandatory, minimum three canonical bookmakers, exact market/selection/line, freshness <=900s, positive Value, historical/sporting/market evidence, committee vetoes, Shadow Ledger and human review remain mandatory. Automatic betting and payments remain disabled.
