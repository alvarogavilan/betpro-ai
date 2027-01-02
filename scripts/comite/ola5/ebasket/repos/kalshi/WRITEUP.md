# Write-up: can Kalshi's in-play eBasketball prices be beaten?

This is the full record: what I tried, in order, why each idea failed, and what an audit of the final strategy
found. Numbers marked **[audit]** are regenerated from the raw data by this repository (`analysis/audit.py`,
`analysis/legacy/repro.py`). Numbers marked **[log]** are quoted from the project's notes written at the time and
were not re-run here; where a re-run exists, the two are shown side by side.

**Status: the project is in its paper-trading phase.** The rule has been paper traded on live games since
2026-12-07 and the test is still running. Paper results here are a snapshot to 2026-12-10 18:53Z, not a verdict.

## Summary

- Kalshi's in-play price for these games is good but not perfectly calibrated: a three-parameter model of score
  and game clock has lower log loss out of sample, especially late in games, where the market overprices the
  trailing team. **[audit]**
- In the backtests, that calibration gap didn't survive the cost of trading on it (the spread plus a fee of about
  1¢ per contract), and three pre-registered or forward tests failed. **[audit]**
- The current rule is in live paper trading. At the snapshot it stood at 130 trades, +2.20¢ per contract, 95% CI
  −4.35¢ to +9.18¢; on the same games the backtest predicted −0.46¢, the difference coming from 24 games where
  live timing differed from the backtest. The test continues. **[audit]**

## 1. Setting

The Valhalla League plays NBA 2K games around the clock: 5-minute quarters, 3-minute overtimes, several games an
hour across two broadcast channels. Kalshi lists a market for each team to win (`KXEBASKETBALLGAME` series),
with roughly $10k of volume per game and thin books **[log]**. Kalshi's game page shows a live scoreboard, fed by a public
"live data" endpoint. Every trader sees that scoreboard, so any edge has to come from using it better or faster.

## 2. Data collection

- **Logger** (`ebball.collector.logger`): every 60 s it discovers new games in the series; for each it polls the
  public live-score endpoint 4 times a second (the fastest rate that never drew an HTTP 429 in a rate probe) and
  records Kalshi's order-book snapshots, deltas and trades over the authenticated websocket. One append-only JSONL
  file per game. All timestamps are local receive time in UTC milliseconds from one clock.
- **Clock reader** (`ebball.clock.reader`): the score feed has no game clock. A separate process pulls the
  broadcast (Kick, Twitch as fallback) at 720p, crops the scoreboard clock, thresholds the digits and classifies
  each by nearest template. A reading counts only when two adjacent frames agree. It also records which game is on
  which channel.
- **Joining clock to game** (`ebball.clock.join`, `ebball.clock.game_time`): readings are cleaned of OCR glitches,
  split at clock resets and mapped to the feed's periods. The broadcast runs several seconds behind the feed, so
  the stream delay is estimated per connection from the moment the scoreboard resets to 5:00 relative to the
  feed's period start. Two views of game time come out:
  - **as-of**: what was known at time t (frames received by t, delay from anchors received by t). Every backtest
    and the paper trader use only this.
  - **hindsight**: uses frames from after t. Used only to fit the model and label stages.
- **Volume**: 1,814 games (3,628 markets) scheduled before the 2026-12-10 snapshot; on disk as of 2026-12-11,
  20.8 GB of game files and 61 clock files (0.17 GB). **[audit]**

### Data gaps

- 2026-11-23 00:56Z to 11-28 23:21Z: no order books. The machine's clock was set 3 hours fast, which made every
  signed websocket request fail (HTTP 401), and the network was also down for 3 days. Those games are excluded.
  The cause is unrelated to prices or outcomes, so excluding them doesn't bias the tests. **[log]**
- About 44 hours lost to shutdowns between 11-30 and 12-03 **[log]**, and about 5.5 hours on 12-10 (19:03Z to
  00:28Z, from the collector's and paper trader's own logs). The collector runs under a watchdog with alerts for a
  dead websocket, clock skew and a stale heartbeat.

## 3. Idea 1: react to the score faster than the market (failed)

The first hypothesis: Kalshi's scoreboard updates, and slower traders reprice after it; read the same feed
quickly and take stale quotes. Measured on websocket games: for each isolated score, when did the book first
move at least 1¢ toward the scorer, relative to when our feed showed the score?

- At the time (4 games, 242 scores): the book moved a median ~1.75 s **before** the feed showed the score. **[log]**
- Re-run on 93 newer games (8,382 scores with a move): the market moved first 82% of the time, a median 1.46 s
  before the feed (interquartile range 0.78 to 2.03 s). **[audit]**

Market makers have a faster source than Kalshi's own scoreboard. Reacting to that scoreboard can't beat them.

## 4. v1: is the in-game price right? (pre-registered test, failed)

The market seemed to move only ~0.6× as much as a simple win-probability model after each score **[log]**, so the
second hypothesis was mispricing rather than speed.

- **Model** (`WinProbModel`): the final margin is the current margin plus a drift (from the pregame price) plus
  Brownian noise over the real time left. With no game clock yet, time left was estimated from period start times.
- **Rule**: late in the game, buy the side the model says is underpriced when model and market mid differ by at
  least a set gap, one contract, hold to settlement.
- In-sample on the first 46 games it looked promising but small (19 trades). **[log]** So it was frozen and tested
  once on the next 242 games, with the pass rule fixed in advance (mean > 0 and 90% CI lower bound > 0).
- Result: +2.8¢ per contract, 90% CI −2.6¢ to +8.7¢, 89 trades. **Fail.** **[log]** Re-run: +2.82¢, 89 trades
  **[audit]**. v1 charged the fee unrounded; with the fee rounded up per order as Kalshi charges it, the result is
  +2.26¢ (cent rounding) to +2.82¢ ($0.0001 rounding). **[audit]**
- Why: the model did forecast better (lower Brier late in games), but it compared itself to the mid and then paid
  half the spread plus the fee, which was about the size of the mispricing. **[log]**

## 5. v2: fix the costs, then test again (pre-registered holdout, failed)

- **Fixes**: enter only when model probability − ask − fee clears a minimum (expected value after costs); fee
  rounded up per 10-contract order; require at least 10 contracts at the ask; stop sampling at the buzzer, not at
  the "closed" status ~26 s later; refit on 288 development games. **[log]**
- **Model choice**: four variants compared by time-ordered 5-fold cross-validation on development games only,
  picked by held-out log loss; the simplest won. CV strategy result (information only): +4.2¢, 90% CI −1.9¢ to
  +11.1¢. **[log]**
- **Holdout**: frozen 2026-11-22 and run once on 683 games logged afterwards: 229 trades, −0.55¢, 90% CI −3.72¢
  to +2.61¢. **Fail.** **[log]** Re-run: 229 trades, −0.55¢ **[audit]** (the re-run counts 685 usable games
  instead of 683; neither extra game trades, and the difference isn't explained).
- Why: again the model beat the market mid on log loss, but not by enough to pay the ask and fee. And the CV
  estimate (+4.2¢) was far above the holdout (−0.55¢): cross-validation runs optimistic when you choose among
  variants on the same data.

## 6. v3: a real game clock

v1 and v2 estimated time left to ±75 s. With the stream clock, the model can use game seconds left directly.

- **Model** (`ClockModel`): margin still to come ~ Normal(β·z₀·g, σ²·(g + c)), with g = as-of game seconds left
  and z₀ = team strength from the pregame price. Three parameters, maximum likelihood.
- **Evaluation**: 10-fold cross-validation over 689 games in contiguous date blocks; every block predicted by a
  model that never saw it. In game time the margin swings *more* at the very end (fouls and free throws with the
  clock stopped), which the c term absorbs. **[log]**
- **Forecasts** (out of sample, per-game log loss, model minus market, 95% CI) **[audit]**:

  | Stage | Rows | Model | Market | Difference |
  |---|---|---|---|---|
  | Whole game | 154,516 | 0.4718 | 0.4786 | −0.0067 [−0.0110, −0.0028] |
  | Q4 + overtime | 28,063 | 0.3450 | 0.3648 | −0.0184 [−0.0250, −0.0125] |
  | Late-game window | 10,217 | 0.3242 | 0.3532 | −0.0265 [−0.0349, −0.0185] |

- **Trading still didn't work.** On 5-second rows the taker rule lost (−2.36¢, 275 trades) **[log]**. A breakdown
  of those trades: 37% of entries came within 5 s of a score the feed hadn't shown yet, almost all against our
  side; the mid had already dropped ~7¢ and the model, on the old score, read the drop as a bargain. Those
  entries were ~85% of the loss. **[log]** It's the latency result from section 3 again: the market knows the score
  first. On 1-second rows, without any filter, the rule was about break-even (+1.24¢, CI −2.75¢ to +5.16¢, 318
  trades). **[audit]**
- **Failed variant: an entry filter, overfitted.** To avoid those stale-score entries I added a guard that skips an
  entry right after an unexplained market move. Chosen inside each cross-validation fold from a 9-setting grid,
  it showed +4.80¢ (90% CI +1.16¢ to +8.19¢, 292 trades) **[log]** and became the pre-registered paper rule. On
  paper it lost: 123 trades, −4.96¢ per contract (95% CI −11.69¢ to +1.97¢), while the same rule without the
  guard made +2.20¢ on the same days **[audit]**. The grid's best corner, a mechanism different from the one intended and a
  paired gain whose CI included zero were all warning signs I noted at the time and acted on anyway. Forward
  testing caught it.

## 7. Idea 4: pregame player ratings (screen, failed)

Players control the same teams game after game, so I tested whether ratings fitted on earlier games (Elo on wins,
a margin rating, per-player market residuals) beat the pregame price. None did, on development or holdout games,
and per-player market errors didn't persist. **[log]** (That code isn't in this repository.)

## 8. Paper trading

**Status: ongoing.** This is the project's current phase; the numbers in this write-up stop at the 2026-12-10
snapshot.

`ebball.paper.trader` runs the rule on live games with no orders. It reads the collector's and clock reader's
files as they're written, so it sees exactly the data the backtest is built from, and it steps the same
`EntryRule` code. Before launch, replaying 60 finished games second by second through the live path gave the
backtest's exact entries (120 of 120). **[log]**

- Two rules ran side by side from 2026-12-07 16:11Z: the guarded rule (the pre-registered one) and the same rule
  without the guard, for a paired comparison.
- On 2026-12-09, after the guarded rule failed, the unguarded rule became the rule under test, with its trades
  since 12-07 counted and no fixed end date. Choosing between two rules after seeing both makes a lucky run more
  likely to pass; the results below should be read with that in mind.
- A live dashboard reports the chance that the true edge is above zero as trades settle (data only, and with a
  skeptical prior centered on zero). Its Streamlit version is `dashboard/app.py`.

## 9. The audit

The audit (`analysis/audit.py`) reruns everything from the raw files, using code copied from the original project
into this package. Paper trades are cut at the snapshot 2026-12-10T18:53:53Z.

**Reproducibility.** The backtest samples were rebuilt from the raw data. 669 of the 689 development games are
byte-identical to the original cache; the other 20 (the most recent) differ only in the hindsight clock (at most
3.4 s), a field used only for fitting. Its stream delay is a median over each connection's anchors, and the
connection live at the original build kept adding anchors afterwards. Refitting the model on the 689 games gives
exactly the frozen parameters. **[audit]**

**Fees.** Kalshi reports this series' fee as quadratic with multiplier 1: 0.07 × C × P × (1−P), rounded up per
order, to the cent or to $0.0001 depending on account type. The backtest and paper trader round to the cent: 1.06¢
per contract on average vs. 1.01¢ unrounded, so they're conservative by ~0.05¢. All 130 paper fees recompute
exactly. **[audit]**

**Fills.** Every fill is at the ask, or 1 − the other market's bid, never the mid. Displayed size at entry: 5th
percentile 16.5 contracts on paper (13.8 in the replay), median ~800, against 10-contract orders. If the order had
filled 1 s later at the then-current ask, the ask was worse in 3.8% of paper entries; the average P&L wouldn't have
dropped (+2.62¢ vs +2.20¢). Not measurable on paper: other traders taking the same quote first. **[audit]**

**Look-ahead.** Every input the rule uses is the last value received at or before the decision time: the feed
score, the order book, the as-of clock (stream-delay anchors stamped with the receive time of the frame that
creates them), and the pregame price (5 s before the game went live). The model was fit on games that ended
before paper trading began. No entry happened at or after the buzzer. What is not look-ahead but still a bias:
the rule's settings were chosen on the same 689 games, so the in-sample and CV numbers are optimistic. **[audit]**

**Results by period** (P&L per contract after fees, one trade per game, 95% bootstrap CI) **[audit]**:

| Period | Trades | Mean | 95% CI | Win | Avg price |
|---|---|---|---|---|---|
| In-sample (frozen model, 689 dev games) | 322 | +1.14¢ | [−2.80, +5.00] | 51% | 48¢ |
| Out-of-sample (10-fold CV) | 318 | +1.24¢ | [−2.75, +5.16] | 52% | 49¢ |
| Out-of-sample walk-forward | 282 | +2.20¢ | [−2.07, +6.33] | 54% | 51¢ |
| Backtest replay, paper period | 129 | −0.46¢ | [−7.44, +6.57] | 41% | 40¢ |
| Paper trading | 130 | +2.20¢ | [−4.35, +9.18] | 43% | 40¢ |

**Paper vs. backtest.** The backtest replayed over the 282 paper-period games traded 129 of them; paper traded
130 (one extra 3¢ buy). On 105 games both made the same trade at the same second and price, with identical P&L
(−0.98¢ each). In the other 24, live timing differed from the backtest (19 same side, a median 0.6 s apart; 5 the
opposite side): paper averaged +16.4¢ there vs. +1.8¢ for the backtest, and on the 5 opposite-side games +34.7¢
vs. −36.0¢. The paired gap, +2.7¢ per trade (95% CI −0.6¢ to +6.8¢), is consistent with luck in timing, but 24
games are too few to rule out a real effect of live timing. **[audit]**

**Calibration.** In the late-game window the market mid is underconfident: priced at 25%, the home team won 14%;
at 15%, 8%; at 75%, 81%; at 85%, 91%. The model's bins sit closer to the diagonal. Within-game samples are
correlated, so the per-game log-loss CIs above are the real test. On the paper-period games the home team won
more often than either predicted across most bins (282 games; noisy). **[audit]**

**What the model claimed.** At entry, the model's expected value averaged about +7¢ per contract in every period;
realized P&L was −0.46¢ to +2.20¢. The rule enters exactly where the model disagrees most with the market, so its
claimed edge is inflated, a winner's curse. **[audit]**

**Sample size.** At the current spread (~36–40¢ per trade), a 95% CI excludes zero only after about 1,244 trades
at the paper effect size (+2.20¢; ~26 more days at ~43 trades a day), or about 3,227 at the out-of-sample effect
(+1.24¢). **[audit]**

**Settlement.** All 971 games (689 development, 282 paper period) settle the same way on the feed's final score as
in Kalshi's official results; the 20 cancelled games aren't among them. **[audit]**

**Secrets.** A read-only scan of the original project's files, its full git history and the raw data found no
keys or tokens. Nothing from its `.env` or raw data is in this repository. **[audit]**

## 10. Conclusions

- In the backtests the in-play market was close to efficient for a taker: a model that forecasts better on average
  couldn't buy its disagreements at a profit, because those disagreements cluster where the market knows
  something the model doesn't (most clearly, a score the public feed hasn't shown yet). Whether the live rule
  does better is the open question of the current paper-trading phase.
- The calibration gap is real and measurable, and it's the result worth keeping: late in games the price
  overstates the trailing team. Exploiting it would need either a faster score source than Kalshi's public feed
  or a market-making approach that earns the spread instead of paying it, each a new hypothesis with its own test.
- Process lessons: the CV-to-holdout gap in v2 (+4.2¢ to −0.55¢) and the guard's collapse on paper are the same
  lesson twice: selection on the same data inflates results, and only data logged after a rule is frozen can
  test it.

## 11. Numbers this repository doesn't reproduce

- The count of v1 exploration variants: the notes say several stages and thresholds were tried in-sample but don't
  list them. Counting each frozen or forward test separately, the project made at least 71 rule evaluations; the
  true number is higher.
- The 2026-11-18 latency measurement (4 games) and the v1/v2 development-stage numbers (in-sample v1, v2 CV) are
  quoted from the notes; the legacy code to rerun them is in `analysis/legacy/`, but the audit reran only the
  pre-registered tests.
- The v3 guard study (+4.80¢ in-fold) and the stale-score breakdown come from `analysis/v3_study.py` as run at the
  time; they weren't regenerated for this write-up.
- The pregame rating screen (section 7): its code isn't included.
