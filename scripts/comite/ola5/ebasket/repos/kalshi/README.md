# How efficient is Kalshi's in-play eBasketball market?

Kalshi lists a win/lose market on every game of the Valhalla League, a 24/7 NBA 2K eBasketball league with
5-minute quarters. I built a data collector that has recorded every game's order book and live score since
2026-11-18, read the game clock off the live broadcast with OCR, fit a win-probability model, and tested a
late-game trading rule three ways: in-sample, out-of-sample, and live paper trading (no real orders).

> **Project status: paper trading.** The rule has been paper traded on live games since 2026-12-07 and the test is
> still running. The paper results below are an interim snapshot (to 2026-12-10), not a final verdict.
> Follow it live: **[live paper trading](https://jonathan-kelly.vercel.app/kalshi/live/)**, updated every minute.

**Project page:** [jonathan-kelly.vercel.app/kalshi](https://jonathan-kelly.vercel.app/kalshi/), the project explained
with charts.

**Result.** The model forecasts the outcome better than Kalshi's in-play price does: lower log loss out of sample,
most clearly in the last minutes of a game, where the market overprices the trailing team. But the gap is too
small to pay the spread and Kalshi's fee in the backtests: no backtest period shows a profit distinguishable from
zero. Whether the rule makes money live is what the current paper-trading phase is testing. The project also shows
the process: pre-registered tests, forward testing, and an audit that reproduces every number from the raw data.

| Period (one trade per game) | Trades | P&L per contract after fees | 95% CI |
|---|---|---|---|
| In-sample: frozen model on the 689 games it was fit on | 322 | +1.14¢ | −2.80 to +5.00 |
| Out-of-sample: 10-fold cross-validation, same games | 318 | +1.24¢ | −2.75 to +5.16 |
| Out-of-sample: walk-forward (fit on earlier games only) | 282 | +2.20¢ | −2.07 to +6.33 |
| Backtest replayed on the paper-trading period | 129 | −0.46¢ | −7.44 to +6.57 |
| **Live paper trading** (ongoing; snapshot 2026-12-07 to 12-10) | 130 | +2.20¢ | −4.35 to +9.18 |

Prices are in cents on a $1 contract; the average entry price was 40–51¢. CIs are bootstrap over games.

![Calibration](results/figures/calibration.png)

![Cumulative P&L](results/figures/equity.png)

## The question

Every trader on Kalshi sees the same live scoreboard. Can a better model of "who wins from here, given the score
and the time left" buy contracts that the market has mispriced, after paying the ask and the fee?

## Data

- **Collector** (`src/ebball/collector/`): discovers each game, polls Kalshi's public live-score endpoint 4 times a
  second, and records the full order book and trades over Kalshi's authenticated websocket. One append-only JSONL
  file per game, every record stamped with local receive time in UTC milliseconds.
- **Game clock** (`src/ebball/clock/`): the score feed has no clock, so a separate process reads the scoreboard
  clock from the Kick/Twitch broadcast with OpenCV (template matching on the digits) and aligns it to the feed by
  estimating the stream delay. The backtest only uses the **as-of** clock: frames received by time t.
- **Volume**: 1,814 games (3,628 markets) by the 2026-12-10 snapshot; 20.8 GB of game files and 0.17 GB of clock
  readings on disk as of 2026-12-11.
  Gaps are documented in [WRITEUP.md](WRITEUP.md#data-gaps) (a 6-day stretch without order books, shutdowns).
- **Settlement**: every backtest and paper outcome (971 games) matches Kalshi's official settlement.

The raw data isn't in this repository; the code reads it, read-only, from a path set in `config/settings.yaml`.

## Method

- **Model** (`src/ebball/model/winprob.py`, `ClockModel`): the score margin still to come is normal, with a drift
  set by team strength (from the pregame price) and a variance that grows with game seconds left. Three
  parameters, fit by maximum likelihood.
- **Rule** (`src/ebball/strategy/rule.py`): late in the game, buy the side whose model probability exceeds the ask
  plus fee by a minimum margin, if the displayed size covers the order; hold to settlement; one trade per game.
  Exact thresholds and fitted values are in the gitignored `config/signal.yaml`.
- **Costs**: Kalshi's fee for this series, 0.07 × C × P × (1−P) rounded up per order; fills at the ask (or 1 − the
  other market's bid), never the mid; 10 contracts per order.
- **Evaluation** (`analysis/audit.py`): splits by game in time order; the out-of-sample model never saw the games
  it predicts; the paper trader runs the same rule code as the backtest, so the two can be compared game by game.

## What the audit found

- **Forecasts.** Out of sample (689 games), the model's log loss beats the market mid overall (−0.0067 per game,
  95% CI −0.0110 to −0.0028), in Q4 + overtime (−0.0184) and most in the late-game window (−0.0265, CI −0.0349 to
  −0.0185). On the 282 paper-period games it's better on every point estimate, but those CIs include zero.
- **Where the market is off.** Late in games the mid is underconfident: when it priced the home team at 25%, the
  home team won 14% of the time; at 75% it won 81%.
- **Why that doesn't pay.** The model claimed about +7¢ of expected value per entry in every period; realized
  results were −0.5¢ to +2.2¢. Entries happen exactly where the model disagrees most with the market, so its claimed
  edge is inflated, and what's left doesn't cover the spread and a ~1¢ fee.
- **Paper vs. backtest.** On 105 of the 129 games both traded, the paper trader and the backtest made the same
  trade at the same second and price, with identical P&L (−0.98¢ each). The whole +2.7¢ difference between paper and
  backtest comes from the other 24 games, where live timing differed, mostly 5 games where paper bought the
  opposite side. 24 games are too few to tell whether that's luck or a real effect of live timing.
- **How much more data.** At the paper effect size (sd ~40¢ per trade), the 95% CI would exclude zero after about
  1,244 trades; at the out-of-sample effect, about 3,227. Paper trading runs ~43 trades a day.
- **Checks that passed**: fee math, fills at the ask with enough displayed size (≥ 10 contracts in ≥ 95% of
  entries), no look-ahead in any input, no secrets in the data or history. Rebuilt from the raw data, 669 of the 689
  development games' samples are byte-identical to the original run (the other 20 differ only in a field used for
  fitting), the frozen model refits to the same parameters, and the earlier pre-registered tests reproduce.

The full process, including the strategies that failed and why, is in **[WRITEUP.md](WRITEUP.md)**.

## Limitations

- Paper trading assumes a fill at the displayed ask; it can't see other traders taking the same quote first.
- The rule's settings were chosen on the same 689 games used for the in-sample and cross-validated numbers, so
  those are optimistic; the walk-forward and paper numbers are the honest ones.
- Over the project, dozens of rule variants were evaluated. The rule now under paper test was promoted after its
  sibling (the same rule plus an entry filter, the original pre-registered test) failed on paper; promoting one of
  two rules after seeing both makes a lucky run more likely to look like an edge.
- Paper trading is ongoing; 130 trades at the snapshot is a small sample, and the CIs above are wide.

## Run it

```bash
python -m venv .venv && .venv/Scripts/activate      # Windows; on macOS/Linux: source .venv/bin/activate
pip install -e ".[collector,clock,analysis,dashboard,dev]"
cp config/settings.example.yaml config/settings.yaml   # set paths.data_root to the collector's data
cp config/signal.example.yaml config/signal.yaml       # fill in the model and rule parameters

pytest                                    # fee math, fills, splits, read-only guard, model, parser (no data needed)
streamlit run dashboard/app.py            # works on the committed results; live with the paper log present
python -m analysis.build_samples          # backtest samples from the raw data (slow the first time)
python -m analysis.fetch_settlements      # Kalshi's official results (public API)
python -m analysis.audit                  # every number above -> results/
python -m analysis.legacy.repro           # re-run the earlier pre-registered tests (v1, v2, latency)
```

Collecting data needs a Kalshi API key in `.env` (`KALSHI_KEY_ID`, `KALSHI_PRIVATE_KEY`):
`python -m ebball.collector.logger`, plus `python -m ebball.clock.reader` for the clock. This repository never
writes inside `data_root`: `ebball.config` refuses any configuration whose output paths point there.

The [live paper-trading page](https://jonathan-kelly.vercel.app/kalshi/live/) on my website is fed by
`python -m ebball.paper.publish`, which sends a compact
snapshot (no model parameters) to the site once a minute; it needs `PUBLISH_TOKEN` in `.env`.

## Layout

```
src/ebball/
  collector/   Kalshi REST + websocket client, live-score feed, per-game logger
  clock/       stream OCR reader, as-of / hindsight game clock, clock-to-game join
  data/        read-only game-file parser, market state at time t
  model/       win-probability models, entry guard
  strategy/    fees, fill logic, entry rule
  backtest/    sample builder, splits, replay, metrics, chance of an edge
  paper/       paper trader, its live clock, and the website snapshot publisher
analysis/      audit, sample builder, the v3 study, clock report, legacy v1/v2/latency code
dashboard/     Streamlit app
results/       audit outputs and figures (no parameters)
tests/         pytest suite (synthetic data)
```

MIT license.
