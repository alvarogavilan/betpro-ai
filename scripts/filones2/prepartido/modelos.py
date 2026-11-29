"""¿Añaden algo las estadísticas previas de los equipos (tiros, tiros a puerta, córners, goles 1ª parte, árbitro, descanso,
rendimiento frente al mercado) a la probabilidad del mercado? Regresión logística con ridge, entrenada SOLO con temporadas
anteriores; predicción fuera de muestra temporada a temporada; luego umbral de apuesta re-elegido a ciegas.
Base de probabilidad: (a) Pinnacle apertura sin margen, (b) Bet365 apertura sin margen (sirve también cuando no hay Pinnacle).
Uso: python3 -I modelos.py apuestas.pkl salida.json
"""
import sys, os, json
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wf import walk_forward, imprime

A = pd.read_pickle(sys.argv[1])
A = A[(A.momento == "ape") | ((A.momento == "cie") & False)].copy()  # solo cuotas de apertura (apostar antes)
A["fracT"] = np.fmax(A.h_nj, A.a_nj) / np.fmax(A.h_ntot, A.a_ntot)
lg = lambda p: np.log(p / (1 - p))

def fit_logit(M, y, lam=1.0, it=25):
    w = np.zeros(M.shape[1])
    for _ in range(it):
        p = 1 / (1 + np.exp(-(M @ w)))
        g = M.T @ (p - y) + lam * np.r_[0, w[1:]]
        H = (M * (p * (1 - p))[:, None]).T @ M + lam * np.diag(np.r_[0, np.ones(len(w) - 1)])
        step = np.linalg.solve(H, g); w -= step
        if np.abs(step).max() < 1e-7: break
    return w

def rasgos(d, mercado):
    s = 1 if True else 0
    sgn = np.where(d.sel == "A", -1.0, 1.0)  # para el visitante, las diferencias se invierten
    F = {}
    for w in (6, 20):
        for c in ("sf", "stf", "cf", "gf", "h1f", "over_win", "pts"):
            F[f"d_{c}_{w}"] = sgn * (d[f"h_{c}_{w}"] - d[f"a_{c}_{w}"])
        for c in ("sa", "sta", "ca", "ga", "h1a"):
            F[f"d_{c}_{w}"] = sgn * (d[f"h_{c}_{w}"] - d[f"a_{c}_{w}"])
        F[f"t_g_{w}"] = d[f"h_gf_{w}"] + d[f"h_ga_{w}"] + d[f"a_gf_{w}"] + d[f"a_ga_{w}"]
        F[f"t_st_{w}"] = d[f"h_stf_{w}"] + d[f"h_sta_{w}"] + d[f"a_stf_{w}"] + d[f"a_sta_{w}"]
        F[f"t_s_{w}"] = d[f"h_sf_{w}"] + d[f"h_sa_{w}"] + d[f"a_sf_{w}"] + d[f"a_sa_{w}"]
        F[f"t_c_{w}"] = d[f"h_cf_{w}"] + d[f"h_ca_{w}"] + d[f"a_cf_{w}"] + d[f"a_ca_{w}"]
        F[f"t_h1_{w}"] = d[f"h_h1f_{w}"] + d[f"h_h1a_{w}"] + d[f"a_h1f_{w}"] + d[f"a_h1a_{w}"]
    F["d_desc"] = sgn * (d.h_descanso.clip(2, 15) - d.a_descanso.clip(2, 15))
    F["parón"] = ((d.h_descanso >= 12) & (d.a_descanso >= 12)).astype(float)
    F["semana"] = d.dow.isin([1, 2, 3]).astype(float)
    F["finT"] = (d.fracT >= 0.8).astype(float)
    F["ref_g"] = np.where(d.ref_n >= 10, d.ref_goles, np.nan)
    F["ref_o"] = np.where(d.ref_n >= 10, d.ref_over, np.nan)
    if mercado == "1X2":  # dummies de selección (interacciones con la diferencia de forma)
        F["isD"] = (d.sel == "D").astype(float)
        for k in list(F):
            if k.startswith("d_"): F[k] = np.where(d.sel == "D", -np.abs(F[k]), F[k])
    if mercado == "OU25":
        sg = np.where(d.sel == "U", -1.0, 1.0)
        F = {k: (v * sg if k.startswith(("t_", "ref_")) else v) for k, v in F.items() if not k.startswith("d_") or "g" in k}
    return pd.DataFrame(F, index=d.index)

res, ll = {}, {}
for mercado in ("1X2", "OU25", "AH"):
    for base in ("PS", "B365"):
        C = A[A.mercado == mercado].copy()
        if base == "PS":
            C = C[C.p.notna()]
            C["pb"] = C.p
        else:
            # Bet365 sin margen (cuota B365 de esa selección, no la mejor de B365/WH)
            X = pd.read_pickle(os.path.join(os.path.dirname(sys.argv[1]), "datos.pkl")).set_index("mid")
            cols = {"1X2": ["BH", "BD", "BA"], "OU25": ["BO", "BU"], "AH": ["BAHH", "BAHA"]}[mercado]
            inv = 1 / X[cols]; fr = inv.div(inv.sum(axis=1), axis=0); fr.columns = {"1X2": list("HDA"), "OU25": list("OU"), "AH": list("HA")}[mercado]
            st = fr.stack(); st.index.names = ["mid", "sel"]
            C = C.drop(columns=["p"]).join(st.rename("pb"), on=["mid", "sel"])
            C = C[C.pb.notna()]
        C = C[C.profit.notna() & np.isfinite(C.pb) & (C.pb > 0.01) & (C.pb < 0.99)]
        if mercado == "AH":
            C = C[C.profit != 0]; C["y"] = (C.profit > 0).astype(float)
        else:
            C["y"] = C.win
        R = rasgos(C, mercado)
        C["pm"] = np.nan
        lls = []
        for T in sorted(C.temp.unique())[1:]:
            tr, te = (C.temp < T).values, (C.temp == T).values
            mu, sd = R[tr].mean(), R[tr].std().replace(0, 1)
            Z = ((R - mu) / sd).fillna(0).clip(-4, 4)
            M = np.column_stack([np.ones(len(C)), lg(C.pb.values), Z.values])
            w = fit_logit(M[tr], C.y.values[tr], lam=50.0)
            p = 1 / (1 + np.exp(-(M[te] @ w)))
            C.loc[te, "pm"] = p
            y = C.y.values[te]; pb = C.pb.values[te]
            l0 = -np.mean(y * np.log(pb) + (1 - y) * np.log(1 - pb)); l1 = -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))
            lls.append(dict(temp=int(T), logloss_base=round(l0, 5), logloss_modelo=round(l1, 5), mejora_pct=round(100 * (l0 - l1) / l0, 3)))
            top = sorted(zip(["c", "lgp"] + list(R.columns), w), key=lambda t: -abs(t[1]))[:6]
        print(mercado, base, lls[-3:], "pesos mayores:", [(k, round(v, 3)) for k, v in top])
        ll[f"{mercado}-{base}"] = lls
        C = C[C.pm.notna()]
        C["edge"] = C.cuota * C.pm - 1
        g = {f"edgeModelo>={u} cuota<={cm}": (lambda u, cm: (lambda d: (d.edge >= u) & (d.cuota <= cm)))(u, cm)
             for u in (0.0, 0.02, 0.04, 0.06, 0.08, 0.10) for cm in (2.5, 4, 10)}
        r, S = walk_forward(C, g, f"Modelo estadísticas {mercado} base {base}", test=[2122, 2223, 2324, 2425, 2526, 2627])
        imprime(r); res[r["nombre"]] = r
json.dump(dict(reglas=res, logloss=ll), open(sys.argv[2], "w"), ensure_ascii=False, indent=1, default=str)
