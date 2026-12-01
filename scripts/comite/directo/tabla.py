"""Calibración del mercado simulado, tabla práctica (situación -> prob. real -> cuota mínima) y detalle de reglas candidatas.
Uso: python3 -I tabla.py <base.pkl> <salida.json>"""
import sys, json, numpy as np, collections
sys.path.insert(0, __file__.rsplit("/", 1)[0])
from nucleo import *
import busqueda_util as BU
D = cargar(sys.argv[1]); P = ajustar(D); per = D["per"]; RESTO = P["RESTO"]; li = D["li"]; NL = len(D["ligas"])
OUT = {}
def lamv(U, var, mkt="otro1T"):
    lam = np.where(P["A"] if U == "A" else P["B"], P["lamA"] if U == "A" else P["lamB"], np.nan)
    msk = P["A"] if U == "A" else P["B"]
    F = None if var == "ingenuo" else factor_F(D, lam, RESTO, msk & (per == 0), "prox10" if mkt == "prox10" else "otro")
    if var == "estrictoLiga":
        L = msk & (per == 0); obs = np.bincount(li[L], D["g1"][L], NL); esp = np.bincount(li[L], lam[L], NL)
        lam = lam * ((obs + 150) / (esp + 150))[li]
    return lam, msk, F

# 1) calibración por periodo: observado / esperado por el mercado simulado
print("== Calibración (otro gol 1T): observado/esperado del mercado simulado, por periodo L/C/T ==")
cal = {}
for U, var in (("A", "ingenuo"), ("A", "estricto"), ("B", "ingenuo"), ("B", "estricto")):
    lam, msk, F = lamv(U, var)
    for m in (10, 20, 30):
        k = D["K"][:, m]; pm = precios(lam, RESTO, F, m, k, "otro1T"); Y = resultado(D, m, "otro1T")
        for kk in (0, 1, 2):
            s = msk & (np.minimum(k, 2) == kk) & np.isfinite(pm)
            r = [round(Y[s & (per == q)].mean() / pm[s & (per == q)].mean(), 3) for q in (0, 1, 2)]
            cal[f"{U}|{var}|m{m}|k{kk}"] = r
            print(U, var, "min", m, "goles", kk, "obs/esp L,C,T =", r, "n_T", int((s & (per == 2)).sum()))
OUT["calibracion"] = cal
# tasas generales por periodo
for q in (0, 1, 2):
    s = per == q; print("periodo", q, "goles 1T/partido", round(D["g1"][s].mean(), 3), "% gol 1T", round(100 * (D["g1"][s] > 0).mean(), 1))

# 2) tabla práctica global y por liga
lamA_s, mA, FA = lamv("A", "estricto")
glob = []
print("\n== Tabla global (todas las ligas) ==")
for mkt in ("otro1T", "over15HT"):
    for m in (10, 12, 15, 20, 25, 30, 35):
        for kk in ((0,) if mkt == "over15HT" else (0, 1, 2, 3)):
            k = np.minimum(D["K"][:, m], 3); Y = resultado(D, m, mkt); s = (k == kk)
            pLC = Y[s & (per <= 1)].mean(); pT = Y[s & (per == 2)].mean(); nLC = int((s & (per <= 1)).sum()); nT = int((s & (per == 2)).sum())
            pm = precios(lamA_s, RESTO, FA, m, D["K"][:, m], mkt); sa = s & mA & np.isfinite(pm)
            od = 1 / (pm[sa] * MARGEN); cmin = 1.05 / pLC
            T = sa & (per == 2); odT = 1 / (pm[T] * MARGEN); yT = Y[T]; b = odT >= cmin
            row = dict(mkt=mkt, m=m, k=kk, pLC=round(100 * pLC, 1), pT=round(100 * pT, 1), nLC=nLC, nT=nT, justa=round(1 / pLC, 2), minima=round(cmin, 2),
                       cuotaMercadoMediana=round(float(np.median(od)), 2), pctSituacionesConCuota=round(100 * b.mean(), 1),
                       roiT_siCuota=round(100 * (yT[b] * odT[b] - 1).mean(), 1) if b.sum() else None, nT_siCuota=int(b.sum()))
            glob.append(row); print(row)
OUT["global"] = glob

# por liga: tasa con shrinkage hacia global (N=80) y validación en ciego
print("\n== ¿Aporta la liga? (Brier en ciego: global vs liga encogida) ==")
liga_rows = []
for m in (10, 15, 20, 25, 30):
    for kk in (0, 1, 2):
        k = np.minimum(D["K"][:, m], 3); Y = resultado(D, m, "otro1T"); s = k == kk
        LC = s & (per <= 1); T = s & (per == 2)
        pg = Y[LC].mean(); n = np.bincount(li[LC], minlength=NL); w = np.bincount(li[LC], Y[LC], NL)
        pl = (w + 80 * pg) / (n + 80)
        nt = np.bincount(li[T], minlength=NL); wt = np.bincount(li[T], Y[T], NL)
        bg = ((Y[T] - pg) ** 2).mean(); bl = ((Y[T] - pl[li[T]]) ** 2).mean()
        print(f"min {m} goles {kk}: Brier global {bg:.4f} liga {bl:.4f}  mejora {100*(bg-bl)/bg:.2f}%")
        for L in range(NL):
            if n[L] >= 100 and nt[L] >= 40:
                liga_rows.append(dict(liga=D["ligas"][L], m=m, k=kk, pLC=round(100 * w[L] / n[L], 1), pEnc=round(100 * pl[L], 1), nLC=int(n[L]), pT=round(100 * wt[L] / nt[L], 1), nT=int(nt[L])))
OUT["ligas"] = liga_rows

# 3) reglas candidatas detalladas (vigilancia: una apuesta por partido)
def regla(nombre, cond, m, mkt, U, var):
    lam, msk, F = lamv(U, var, mkt)
    k = D["K"][:, m]; Y = resultado(D, m, mkt); pm = precios(lam, RESTO, F, m, k, mkt)
    s = cond(k, m) & msk & np.isfinite(pm)
    p = Y[s & (per <= 1)].mean(); cmin = 1.05 / p; od = 1 / (pm * MARGEN)
    T = s & (per == 2); b = T & (od >= cmin)
    ret = Y[b] * od[b] - 1
    cob = BU.cobertura(D["d"][b], ret)
    allT = s & (per == 2)
    return dict(regla=nombre, U=U, var=var, pLC=round(100 * p, 1), justa=round(1 / p, 2), minima=round(cmin, 2), situacionesT=int(allT.sum()), pT=round(100 * Y[allT].mean(), 1),
                apuestasT=int(b.sum()), aciertoT=round(100 * Y[b].mean(), 1) if b.sum() else None, cuotaMedia=round(float(od[b].mean()), 2) if b.sum() else None,
                roiT=round(100 * ret.mean(), 1) if b.sum() else None, ee=round(100 * ret.std() / np.sqrt(max(1, b.sum())), 1) if b.sum() else None, **cob,
                diasSituacion=BU.cobertura(D["d"][allT], Y[allT])["dias"])
reglas = []
cands = [("2 goles al min 25 -> otro gol 1T", lambda k, m: k == 2, 25, "otro1T"),
         ("2 goles al min 14 -> otro gol 1T", lambda k, m: k == 2, 14, "otro1T"),
         ("3+ goles al min 35 -> otro gol 1T", lambda k, m: k >= 3, 35, "otro1T"),
         ("0-0 al min 12 -> gol 1T", lambda k, m: k == 0, 12, "otro1T"),
         ("1 gol al min 20 -> otro gol 1T", lambda k, m: k == 1, 20, "otro1T"),
         ("0-0 al min 30 -> gol 1T", lambda k, m: k == 0, 30, "otro1T")]
print("\n== Reglas candidatas (ciego 2025-07..2026-11) ==")
for nm, c, m, mkt in cands:
    for U, var in (("A", "ingenuo"), ("A", "estricto"), ("A", "estrictoLiga"), ("B", "ingenuo"), ("B", "estricto")):
        r = regla(nm, c, m, mkt, U, var); reglas.append(r); print(r)
OUT["reglas"] = reglas
json.dump(OUT, open(sys.argv[2], "w"), ensure_ascii=False, default=float)
