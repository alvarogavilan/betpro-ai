"""Reglas de apuesta a Bet365 APERTURA con valor = cuota365 * p_pred - 1 >= umbral.

Modelos de p: avg (media apertura sin margen), max (máximo apertura normalizado), ps (Pinnacle apertura;
desaparece ene-2026), bfe (Betfair Exchange apertura; sólo 2024+), ridge / lgb (predicción del cierre justo),
oracle (cierre justo real: NO apostable, sólo cota superior).
Se elige en 2022-23..2023-24 y se mira el ciego 2024-25..2026-27.
"""
import json, math, os
import numpy as np, pandas as pd

OUT = os.environ.get("SINAPI_DIR", "/tmp/claude-0/-home-user/38a4373c-1e6e-580e-b798-10ea0fb1552a/scratchpad/sinapi")
HERE = os.path.dirname(os.path.abspath(__file__))
SIDES = ["H", "D", "A", "O", "U", "AHH", "AHA"]
MODELS = ["avg", "max", "ps", "ridge", "lgb"]
THR = [0.0, 0.02, 0.04, 0.06, 0.08, 0.10]


def ah_ret(margin, line, odds):
    """Retorno por unidad de una apuesta AH (margen a favor del lado, línea del lado). Cuartos repartidos."""
    q = np.round(line * 4) % 2 == 1
    out = np.zeros(len(margin))
    for half_lines, w in (((line - 0.25), 0.5), ((line + 0.25), 0.5)):
        r = margin + half_lines
        out += np.where(q, w * np.where(r > 0, odds - 1, np.where(r == 0, 0, -1)), 0)
    r = margin + line
    out += np.where(~q, np.where(r > 0, odds - 1, np.where(r == 0, 0, -1)), 0)
    return out


def returns(P):
    m = (P.fthg - P.ftag).values
    t = (P.fthg + P.ftag).values
    R = {}
    R["H"] = np.where(m > 0, P.o365H - 1, -1.0)
    R["D"] = np.where(m == 0, P.o365D - 1, -1.0)
    R["A"] = np.where(m < 0, P.o365A - 1, -1.0)
    R["O"] = np.where(t > 2.5, P.o365O - 1, -1.0)
    R["U"] = np.where(t < 2.5, P.o365U - 1, -1.0)
    R["AHH"] = ah_ret(m, P.ahl.values, P.o365AHH.values)
    R["AHA"] = ah_ret(-m, -P.ahl.values, P.o365AHA.values)
    return R


def stats(sel_pnl, dates):
    n = len(sel_pnl)
    if n == 0:
        return dict(n=0)
    pnl = np.asarray(sel_pnl)
    se = pnl.std(ddof=1) / math.sqrt(n) if n > 1 else np.nan
    mon = pd.Series(pnl).groupby(pd.DatetimeIndex(dates).to_period("M")).sum()
    return dict(n=n, roi=100 * pnl.mean(), se=100 * se if n > 1 else np.nan,
                z=pnl.mean() / se if n > 1 and se > 0 else np.nan, verdes=f"{int((mon > 0).sum())}/{len(mon)}")


def main():
    P = pd.read_pickle(f"{OUT}/preds.pkl")
    R = returns(P)
    odds = {s: P[f"o365{s}"].values for s in SIDES}
    rows, sel_store = [], {}
    for mdl in MODELS + ["bfe", "oracle"]:
        for s in SIDES:
            pc = "close" if mdl == "oracle" else mdl
            col = f"p_{pc}_{s}"
            if col not in P or P[col].isna().all():
                continue
            v = odds[s] * P[col].values - 1
            ok = np.isfinite(v) & np.isfinite(R[s]) & (odds[s] > 1)
            for thr in THR:
                m = ok & (v >= thr)
                for per in ("entrenar", "elegir", "ciego"):
                    mm = m & (P.periodo.values == per)
                    st = stats(R[s][mm], P.date.values[mm])
                    rows.append(dict(modelo=mdl, lado=s, umbral=thr, periodo=per, **st))
                sel_store[(mdl, s, thr)] = m
    T = pd.DataFrame(rows)
    W = T.pivot_table(index=["modelo", "lado", "umbral"], columns="periodo", values=["n", "roi", "z"]).reset_index()
    W.columns = ["_".join([c for c in col if c]) for col in W.columns]
    W.to_csv(f"{HERE}/configs_todas.csv", index=False)
    pd.set_option("display.width", 250); pd.set_option("display.max_rows", 400)
    apostables = W[W.modelo.isin(MODELS)]
    print("configuraciones apostables evaluadas:", len(apostables), "(+ bfe/oracle diagnóstico)")
    # selección en 'elegir': n>=150 y z_elegir>=2
    cand = apostables[(apostables.n_elegir >= 150) & (apostables.z_elegir >= 2.0)].sort_values("z_elegir", ascending=False)
    print("\nSupervivientes en ELEGIR (n>=150, z>=2):\n", cand.round(2).to_string())
    print("\nOracle (cierre real, cota superior):\n", W[W.modelo == "oracle"].round(2).to_string())
    print("\nTodas con roi_elegir>0, ordenadas por z_elegir (top 40):\n",
          apostables[apostables.roi_elegir > 0].sort_values("z_elegir", ascending=False).head(40).round(2).to_string())
    print("\nBFE apertura (sólo ciego):\n", W[W.modelo == "bfe"][["lado", "umbral", "n_ciego", "roi_ciego", "z_ciego"]].round(2).to_string())
    # resumen por (modelo, lado) en ciego a umbral 0.04
    json.dump(dict(n_configs=int(len(apostables)), candidatas=cand.round(3).to_dict("records")),
              open(f"{HERE}/seleccion.json", "w"), indent=1, default=float)
    pd.to_pickle(dict(sel=sel_store, R=R), f"{OUT}/sel.pkl")


if __name__ == "__main__":
    main()
