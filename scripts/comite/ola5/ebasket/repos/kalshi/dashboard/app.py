"""Streamlit dashboard: calibration, backtest vs. paper equity, and the chance of an edge as paper trades settle.

Reads results/ (the audit's committed outputs) and, if it exists, the live paper-trader log at
dashboard.paper_trades (read-only). Without the live log it shows the committed snapshot.

Run: streamlit run dashboard/app.py
"""

from __future__ import annotations

import json
import math
import time
from pathlib import Path

import altair as alt
import pandas as pd
import streamlit as st

from ebball.backtest.edge import edge_stats, load_trades
from ebball.util import ROOT, load_config

BLUE, ORANGE, GRAY, INK2 = "#257de0", "#f47230", "#9a9a9a", "#666666"

st.set_page_config(page_title="Kalshi eBasketball: market efficiency", layout="wide")
cfg = load_config()
RES = ROOT / cfg["audit"]["results_dir"]
D = cfg.get("dashboard", {})
RULE = cfg["audit"]["paper_rule"]
PRIOR_SD_C = D.get("prior_sd_c", 3)


@st.cache_data
def results() -> dict:
    return json.loads((RES / "audit_results.json").read_text(encoding="utf-8"))


@st.cache_data
def trades(name: str) -> list[dict]:
    with open(RES / f"trades_{name}.jsonl", encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def paper() -> tuple[list[dict], str]:
    """Settled paper trades, oldest first, from the live log if present, else the committed snapshot."""
    live = Path(D.get("paper_trades", ""))
    if live.is_file():
        tr = [t for t in load_trades(live, RULE) if t["settled"]]
        return sorted(tr, key=lambda t: t["t_settle"]), "live paper log"
    tr = [{**t, "settled": True, "t_settle": t["t"]} for t in trades("paper")]
    return tr, f"snapshot to {results()['paper_until']}"


def cents(x: float, d: int = 1) -> str:
    return f"{'+' if x > 0 else '−' if x < 0 else ''}{abs(x):.{d}f}¢"


def pct(p: float) -> str:
    return ">99%" if p > 0.99 else "<1%" if p < 0.01 else f"{p:.0%}"


R = results()
P = R["periods"]

st.title("How efficient is Kalshi's in-play eBasketball market?")
st.caption("A late-game taker rule built on a score-and-game-clock win-probability model, tested by backtest and "
           "by live paper trading (no real orders). P&L is per contract after Kalshi's fees.")


@st.fragment(run_every=f"{D.get('refresh_s', 30)}s")
def live_section() -> None:
    tr, source = paper()
    e = edge_stats(tr, prior_sd_c=PRIOR_SD_C, thresholds_c=(1, 3, 5), min_trades=10)
    c1, c2, c3, c4 = st.columns(4)
    if e.get("p") is None:
        st.info("Not enough settled paper trades yet.")
        return
    c1.metric("Settled paper trades", f"{e['n']}", help=f"Source: {source}. Updated {time.strftime('%H:%M:%S')}.")
    c2.metric("Average P&L per contract", cents(e["mean"] * 100),
              help=f"90% range {cents(e['ci90'][0] * 100)} to {cents(e['ci90'][1] * 100)} (normal approximation).")
    c3.metric("Chance of a real edge", pct(e["p"]),
              help="Chance the true average P&L per contract is above zero, from the trades alone.")
    c4.metric("…with a skeptical prior", pct(e["p_prior"]),
              help=f"Same, assuming beforehand that true edges are usually near zero (normal, sd {PRIOR_SD_C}¢).")
    rp = P["REPLAY"]
    st.caption(f"Source: {source}. For comparison, the backtest replayed over the same games ({rp['n']} trades, to "
               f"{R['paper_until']}) predicted {cents(rp['mean_c'], 2)} per contract. Chance the edge is above "
               + ", ".join(f"{round(a['c'] * 100)}¢: {pct(a['p'])}" for a in e["above"]) + ".")

    left, right = st.columns(2)
    with left:
        st.subheader("Chance of an edge after each settled trade")
        s = pd.DataFrame(e["series"])
        long = pd.concat([s.assign(series="data only", prob=s["p"]),
                          s.assign(series=f"skeptical prior (sd {PRIOR_SD_C}¢)", prob=s["p_prior"])])
        base = alt.Chart(long).encode(
            x=alt.X("k:Q", title="settled paper trades"),
            y=alt.Y("prob:Q", title="chance the true edge > 0", scale=alt.Scale(domain=[0, 1]),
                    axis=alt.Axis(format="%")),
            color=alt.Color("series:N", title=None, scale=alt.Scale(range=[BLUE, ORANGE]),
                            legend=alt.Legend(orient="top", labelLimit=0)),
            tooltip=[alt.Tooltip("k:Q", title="trade"), alt.Tooltip("series:N"), alt.Tooltip("prob:Q", format=".0%")])
        half = alt.Chart(pd.DataFrame({"y": [0.5]})).mark_rule(color=INK2, strokeDash=[4, 4]).encode(y="y:Q")
        st.altair_chart(half + base.mark_line(strokeWidth=2), width="stretch")
    with right:
        st.subheader("Average P&L per contract so far, with 95% range")
        rows, s1, s2 = [], 0.0, 0.0
        for k, t in enumerate(tr, 1):
            x = t["pnl"] * 100
            s1, s2 = s1 + x, s2 + x * x
            if k >= 10:
                m = s1 / k
                se = math.sqrt(max(0.0, (s2 - s1 * s1 / k) / (k - 1)) / k)
                rows.append({"k": k, "mean": m, "lo": m - 1.96 * se, "hi": m + 1.96 * se})
        df = pd.DataFrame(rows)
        x = alt.X("k:Q", title="settled paper trades")
        band = alt.Chart(df).mark_area(opacity=0.18, color=BLUE).encode(x=x, y=alt.Y("lo:Q", title="cents per contract"), y2="hi:Q")
        line = alt.Chart(df).mark_line(color=BLUE, strokeWidth=2).encode(
            x=x, y="mean:Q", tooltip=[alt.Tooltip("k:Q", title="trade"), alt.Tooltip("mean:Q", title="average ¢", format="+.2f"),
                                      alt.Tooltip("lo:Q", title="95% low", format="+.2f"), alt.Tooltip("hi:Q", title="95% high", format="+.2f")])
        zero = alt.Chart(pd.DataFrame({"y": [0]})).mark_rule(color=INK2).encode(y="y:Q")
        st.altair_chart(band + zero + line, width="stretch")

    st.subheader("Cumulative P&L: backtest vs. paper")
    eq = []
    for name, v in (("backtest, out-of-sample", trades("oos")), ("backtest replay, paper-period games", trades("replay")),
                    ("paper trading", tr)):
        c = 0.0
        for i, t in enumerate(sorted(v, key=lambda t: t["t"]), 1):
            c += t["pnl"] * 100
            eq.append({"trade": i, "cum": c, "series": f"{name} ({len(v)})"})
    eqd = pd.DataFrame(eq)
    chart = alt.Chart(eqd).mark_line(strokeWidth=2).encode(
        x=alt.X("trade:Q", title="trade number (time order)"),
        y=alt.Y("cum:Q", title="cumulative P&L, cents per contract"),
        color=alt.Color("series:N", title=None, sort=None, scale=alt.Scale(range=[GRAY, BLUE, ORANGE]),
                        legend=alt.Legend(orient="top", labelLimit=0)),
        tooltip=[alt.Tooltip("series:N"), alt.Tooltip("trade:Q"), alt.Tooltip("cum:Q", title="cumulative ¢", format="+.0f")])
    st.altair_chart(chart + alt.Chart(pd.DataFrame({"y": [0]})).mark_rule(color=INK2).encode(y="y:Q"), width="stretch")
    st.caption("One contract per trade. The backtest lines come from the audit snapshot; the paper line updates as "
               "trades settle.")


live_section()

st.subheader("Calibration: predicted win probability vs. how often the home team won")
cols = st.columns(3)
for col, (title, v) in zip(cols, R["calibration_bins"].items()):
    df = pd.DataFrame([{"pred": a, "real": b, "n": n, "source": "Kalshi market (mid)"} for a, b, n in v["market"]]
                      + [{"pred": a, "real": b, "n": n, "source": "model"} for a, b, n in v["model"]])
    diag = alt.Chart(pd.DataFrame({"x": [0, 1], "y": [0, 1]})).mark_line(color=INK2, strokeDash=[4, 4]).encode(x="x:Q", y="y:Q")
    enc = dict(x=alt.X("pred:Q", title="predicted P(home wins)", scale=alt.Scale(domain=[0, 1])),
               y=alt.Y("real:Q", title="home won", scale=alt.Scale(domain=[0, 1])),
               color=alt.Color("source:N", title=None, scale=alt.Scale(domain=["Kalshi market (mid)", "model"], range=[BLUE, ORANGE]),
                               legend=alt.Legend(orient="top", labelLimit=0)),
               tooltip=[alt.Tooltip("source:N"), alt.Tooltip("pred:Q", title="predicted", format=".0%"),
                        alt.Tooltip("real:Q", title="home won", format=".0%"), alt.Tooltip("n:Q", title="samples")])
    ch = diag + alt.Chart(df).mark_line(strokeWidth=2, point=alt.OverlayMarkDef(size=60, filled=True)).encode(**enc)
    with col:
        st.markdown(f"**{title}**  \n{v['rows']:,} samples, {v['games']} games")
        st.altair_chart(ch.properties(height=320), width="stretch")
st.caption("Samples within a game are correlated, so these bins look more precise than they are; the per-game "
           "log-loss comparison in the README is the real test.")

st.subheader("Results by period")
tab = pd.DataFrame([{"period": s["name"], "trades": s["n"], "mean ¢/contract": f"{s['mean_c']:+.2f}",
                     "95% CI": f"[{s['ci95_c'][0]:+.2f}, {s['ci95_c'][1]:+.2f}]", "win rate": f"{s['win']:.0%}",
                     "avg price": f"{s['avg_px'] * 100:.0f}¢"} for k, s in P.items() if k != "PAPER_official"])
st.dataframe(tab, hide_index=True, width="stretch")
st.caption(f"Snapshot to {R['paper_until']}. One trade per game; 95% bootstrap CIs over games. "
           "Source: python -m analysis.audit.")
