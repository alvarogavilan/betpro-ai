import json, numpy as np, pandas as pd
from statistics import NormalDist
src = open("cartera_fiera.py").read().split("# búsqueda:")[0]
exec(src.replace("S = 500; rng = np.random.default_rng(11)", "S = 1000; rng = np.random.default_rng(99)"))   # Monte Carlo NUEVO e independiente para validar al optimizador
F = pd.read_csv("busqueda_pesos.csv")
def w_de(s): return {a: float(b) for a, b in (x.split(":") for x in s.split())}
# revalidación: los 150 mejores repartos de la búsqueda se vuelven a medir con simulaciones nuevas (evita elegir por ruido)
C = F[F.vacios <= 4]
cand = pd.concat([C.nlargest(50, "p_ganar"), C.nlargest(50, "p_mes"), C.nlargest(30, "dias_verdes"), C.nlargest(30, "esperado")]).drop_duplicates("pesos")
RV = pd.DataFrame([dict(pesos=s_, **{k: v for k, v in evalua(w_de(s_)).items()}) for s_ in cand.pesos])
RV.to_csv("revalidacion.csv", index=False)
print(RV.nlargest(8, "p_ganar")[["pesos", "esperado", "p_ganar", "p_mes", "dias_verdes", "vacios"]].round(1).to_string())
top = RV[RV.p_ganar >= RV.p_ganar.max() - 0.01]
FIN = {
 "fiera": ("La fiera: más probabilidad de acabar ganando", top.nlargest(1, "esperado").pesos.iloc[0]),
 "dias": ("Máximos días verdes", RV.nlargest(1, "dias_verdes").pesos.iloc[0]),
 "maximo": ("Máximo beneficio esperado", RV.nlargest(1, "esperado").pesos.iloc[0]),
 "plano": ("Todo a 100 € (la cima de antes)", "NBA2_K2:1 NBA1:1 NHL_R1:1 NHL_R2:1 F_EMPATE:1 GRATIS_EMPATE:1 F_R:1 TENIS_CLV:1 ESPORTS_ELO:1"),
}
out = {"finalistas": {}, "n_repartos": len(F)}
for k, (nom, s) in FIN.items():
    r = evalua(w_de(s), full=True); out["finalistas"][k] = dict(nombre=nom, pesos=w_de(s), **r)
    print(k, {a: (round(b, 1) if isinstance(b, float) else b) for a, b in r.items() if a not in ("d", "meses")})
# fiabilidad por estrategia: tres maneras de medir la ventaja
fia = []
for e in EST:
    P = L[L.estrategia == e]; n = len(P); roi = P.pnl.mean(); se = P.pnl.std() / np.sqrt(n)
    mu, sd = POST[e]
    h = P.sort_values("fecha"); a, b = h.iloc[: n // 2].pnl.mean(), h.iloc[n // 2:].pnl.mean()
    mercado = E.get(e, {}).get("ev_proxy_pct")
    if e == "GRATIS_EMPATE": mercado = 1.7
    fia.append(dict(e=e, n=n, roi_real=round(100 * roi, 1), se=round(100 * se, 1), mitad1=round(100 * a, 1), mitad2=round(100 * b, 1), mercado=mercado,
                    post=round(100 * mu, 2), post_sd=round(100 * sd, 2), p_pos=round(100 * (1 - NormalDist(mu, sd).cdf(0))),
                    suerte=round(100 * (1 - (mu / roi if roi > 0 else 0)), 0) if roi > 0 else None))
out["fiabilidad"] = fia
# frontera: mejor P(ganar) para cada nivel de esperado
Fv = RV.copy(); Fv["b"] = (Fv.esperado // 200) * 200
fr = Fv.loc[Fv.groupby("b").p_ganar.idxmax()].sort_values("esperado")
out["frontera"] = fr[["esperado", "p_ganar", "p_mes", "dias_verdes", "p10", "p90", "pesos"]].round(1).to_dict("records")
out["revalidados"] = len(RV)
out["nube"] = F.sample(min(2500, len(F)), random_state=2)[["esperado", "p_ganar", "dias_verdes", "vacios"]].round(1).values.tolist()
out["t1"] = json.load(open("tabla_1t.json"))
P1 = json.load(open("resultados_primera_parte.json"))
out["busqueda1t"] = {s: {k: v for k, v in P1[s].items() if k != "top"} for s in ("liga", "opt", "dura")}
json.dump(out, open("fiera.json", "w"), ensure_ascii=False, default=float)
for x in fia: print(x)
print(fr[["esperado", "p_ganar", "p_mes", "dias_verdes"]].to_string())
