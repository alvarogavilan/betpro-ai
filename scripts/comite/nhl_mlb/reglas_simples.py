"""Reglas simples y transparentes para totales en APERTURA (1.91): 'forma goleadora reciente vs total de apertura'.
señal = exp_tot_minus_openN = media((GF_local+GC_visit+GF_visit+GC_local)/2 en últimos N) - total de apertura.
Over si señal >= +u ; Under si señal <= -u. u y N elegidos en ELECCIÓN por ROI implícito (CLV); test ciego."""
import numpy as np, pandas as pd, json
from experiments import OUT, split, bets_tot_open, summ

out = {}
for sp in ("nhl", "mlb"):
    F = split(pd.read_parquet(f"{OUT}/features_{sp}.parquet"))
    rows = []
    for N in (10, 20):
        for mode in ("ambos", "solo_over", "solo_under"):
            for u in ((0.25, 0.5, 0.75, 1.0, 1.25) if sp == "nhl" else (0.5, 1.0, 1.5, 2.0, 2.5)):
                r = dict(N=N, mode=mode, u=u)
                for part in ("train", "choose", "test"):
                    T = F[F.part == part]; x = T[f"exp_tot_minus_open{N}"].values
                    side = np.where(x >= u, 1, np.where(x <= -u, -1, 0))
                    if mode == "solo_over": side[side < 0] = 0
                    if mode == "solo_under": side[side > 0] = 0
                    k = side != 0
                    s = summ(bets_tot_open(T[k], side[k])) if k.sum() else dict(n=0)
                    for kk in ("n", "roi", "z", "roi_imp", "clv_mean"):
                        r[f"{part[:2]}_{kk}"] = s.get(kk)
                rows.append(r)
    R = pd.DataFrame(rows)
    R.to_csv(f"{OUT}/reglas_simples_{sp}.csv", index=False)
    ok = R[(R.ch_n >= 40)]
    best = ok.loc[ok.ch_roi_imp.idxmax()]
    T = F[F.part == "test"]; x = T[f"exp_tot_minus_open{int(best.N)}"].values
    side = np.where(x >= best.u, 1, np.where(x <= -best.u, -1, 0))
    if best["mode"] == "solo_over": side[side < 0] = 0
    if best["mode"] == "solo_under": side[side > 0] = 0
    k = side != 0
    b = bets_tot_open(T[k], side[k])
    out[sp] = dict(elegida=dict(N=int(best.N), modo=best["mode"], u=float(best.u), ch_roi_imp=float(best.ch_roi_imp), ch_n=int(best.ch_n)),
                   test=summ(b, T.date))
    print(sp); print(R.to_string())
json.dump(out, open(f"{OUT}/reglas_simples.json", "w"), indent=1, default=str)
print(json.dumps(out, indent=1, default=str))
