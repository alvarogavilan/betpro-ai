"""Apuestas de 50 a 100 € (decisión del usuario): ¿qué pasa con cada banca inicial? Ruina, días/meses verdes, ganancia.
Misma selección definitiva (todo con ventaja, fuera lo que no llega a 1 € en la escala de 400 €) y misma incertidumbre."""
import json, numpy as np, pandas as pd
src = open("seleccion_diaria.py").read().split("RES, DET = [], {}")[0].replace("S = 2000", "S = 2000")
exec(src)
sel, k = POL["12 · Política 10 sin NBA de ventaja prevista < 4,4 %"]; sel = np.asarray(sel, bool)
k = np.where(sel, k, 0.0)
VAR = {}
for nombre, f in {
    "escala 50-100 (1 € → 50, 8 € → 100)": lambda x: np.where(x > 0, 50 + (np.clip(x, 1, 8) - 1) / 7 * 50, 0),
    "plano 50 €": lambda x: np.where(x > 0, 50.0, 0),
    "plano 100 €": lambda x: np.where(x > 0, 100.0, 0),
    "proporcional ×12,5 (1 € → 12,5 €; 8 € → 100)": lambda x: np.where(x > 0, np.clip(x * 12.5, 12.5, 100), 0),
}.items():
    VAR[nombre] = f(k)
orden = np.argsort(B.i.values, kind="stable"); iv = B.i.values[orden]
res = []; CALS = {}
for nombre, st in VAR.items():
    st = st[orden]; selo = st > 0; cu = B.cuota.values[orden]; Wo = WIN[:, orden]
    pnl = np.where(Wo, cu - 1, -1.0) * st[None, :]
    day = np.zeros((S, D))
    for s in range(S): day[s] = np.bincount(iv, pnl[s], D)
    act = np.bincount(iv[selo], minlength=D) > 0
    Mm = np.stack([day[:, mi == j].sum(1) for j in range(NM)], 1)
    esp = float((B.edge_pick.values[orden] * st).sum())
    apuesta_dia = np.bincount(iv, st, D)
    for banca0 in [400, 1000, 2500, 5000, 10000, 20000]:
        bank = banca0 + np.cumsum(day, 1)
        # ruina: el saldo no llega para las apuestas del día siguiente (o baja de 50 €)
        need = np.maximum(apuesta_dia, 50)
        ruina = ((bank[:, :-1] < need[None, 1:]) & act[None, 1:]).any(1) | (bank.min(1) < 50)
        res.append(dict(importes=nombre, banca=banca0, ruina=100 * ruina.mean(), p_ganar=100 * float((bank[:, -1] > banca0).mean() * (1 - 0)),
                        final_p50=float(np.median(np.where(ruina, 0, bank[:, -1]))), esperado_mes=esp / NM, mes_p10=float(np.percentile(Mm, 10)), mes_p90=float(np.percentile(Mm, 90)),
                        dias_verdes=100 * float((day[:, act] > 0).mean()), meses_verdes=100 * float((Mm > 0).mean()),
                        apuesta_media=float(st[selo].mean()), apuestas_dia=float(selo.sum() / act.sum()), dinero_dia=float(apuesta_dia[act].mean()),
                        bache_p50=float(np.median((np.maximum.accumulate(np.cumsum(day, 1), 1) - np.cumsum(day, 1)).max(1))),
                        bache_p90=float(np.percentile((np.maximum.accumulate(np.cumsum(day, 1), 1) - np.cumsum(day, 1)).max(1), 90))))
    if nombre.startswith("escala") or nombre.startswith("plano 100"):
        real = np.bincount(iv, B.pnl.values[orden] * st, D)
        CAL = [dict(mes=str(m), esperado=round(float(np.median(Mm[:, j]))), media=round(float(Mm[:, j].mean())), p_verde=round(100 * float((Mm[:, j] > 0).mean())),
                    p10=round(float(np.percentile(Mm[:, j], 10))), p90=round(float(np.percentile(Mm[:, j], 90))), real=round(float(np.bincount(mi, real, NM)[j]))) for j, m in enumerate(MU)]
        DIAS = {str(dias[i].date()): [round(float(real[i])), round(100 * float((day[:, i] > 0).mean()))] for i in range(D) if act[i]}
        REAL = dict(total=float(real.sum()), dias_verdes=100 * float((real[act] > 0).mean()), meses_verdes=int((np.bincount(mi, real, NM) > 0).sum()),
                    peor_dia=float(real.min()), mejor_dia=float(real.max()), peor_mes=float(np.bincount(mi, real, NM).min()))
        CALS["escala" if nombre.startswith("escala") else "plano100"] = dict(calendario=CAL, dias=DIAS, real=REAL)
R = pd.DataFrame(res); pd.set_option("display.width", 260); print(R.round(1).to_string())
json.dump(dict(tabla=R.round(1).to_dict("records"), **CALS["escala"], variantes=CALS), open("banca_grande.json", "w"), ensure_ascii=False)
print(REAL); print(pd.DataFrame(CAL).to_string())
