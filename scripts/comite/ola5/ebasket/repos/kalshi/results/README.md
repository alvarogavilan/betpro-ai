# Results

Generated from the raw data by `python -m analysis.audit` and `python -m analysis.legacy.repro`. Paper trades are
cut at the snapshot in `audit_results.json` (`paper_until`). No model parameters or per-trade model outputs are
included.

| File | Contents |
|---|---|
| `audit_results.json` | Everything the audit reports: cache reproducibility, results by period with 95% bootstrap CIs, fills and latency, fees, paper vs. backtest game by game, forecast scores, calibration bins, settlement check |
| `repro_tests.json` | The earlier pre-registered tests re-run from raw data: v1 (three fee roundings), v2 holdout, score latency |
| `trades_is.jsonl`, `trades_oos.jsonl`, `trades_wf.jsonl` | Backtest trades: in-sample, 10-fold cross-validation, walk-forward |
| `trades_replay.jsonl` | The backtest replayed over the paper-trading period's games |
| `trades_paper.jsonl` | Paper trades (the rule under test) |
| `figures/calibration.png` | Predicted vs. realized home-win rate, market mid vs. model |
| `figures/equity.png` | Cumulative P&L per contract: out-of-sample backtest, replay, paper |

Trade files have one JSON object per line: `event` (Kalshi event ticker), `t` (entry time, UTC ms), `side`
(home/away), `px` (price paid per contract, $), `fee` (fee per contract, $), `win` (1/0), `pnl` (win − px − fee).
