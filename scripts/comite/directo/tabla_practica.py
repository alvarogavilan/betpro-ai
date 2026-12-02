"""Tabla práctica para el directo: prob. real de 'otro gol antes del descanso' según minuto, goles ya marcados y
(a) cuota prepartido Más de 2.5 de Bet365 (ligas con cuota real), (b) % de gol 1T de la liga (todas las ligas).
Prob. estimada en aprendizaje+elección (<= 2025-06), comprobada en ciego (2025-07..2026-11).
También: regla '2 goles hacia el min 20-25' con mercado estricto re-calibrado con TODO lo anterior al ciego.
Uso: python3 -I tabla_practica.py <base.pkl> <salida.json>"""
import sys, json, numpy as np, math
sys.path.insert(0, __file__.rsplit("/", 1)[0])
from nucleo import *
import busqueda_util as BU
D = cargar(sys.argv[1]); P = ajustar(D); per = D["per"]; RESTO = P["RESTO"]
OUT = {}
# cuota Más de 2.5 aproximada (sin margen) a partir de lambda: p_over -> cuota justa
lam = D["lamM"]; pov = 1 - np.exp(-lam) * (1 + lam + lam ** 2 / 2); cuo = 1 / pov
BK = [(0, 1.62, "<=1.60"), (1.62, 1.85, "1.62-1.83"), (1.85, 2.10, "1.85-2.08"), (2.10, 99, ">=2.10")]   # cuota Bet365 ~ justa/1.03
tabA = []
print("== (a) Por cuota prepartido Más 2.5 (Bet365, aprox.) ==")
for lo, hi, nm in BK:
    b = np.isfinite(cuo) & (cuo * 0.97 >= lo) & (cuo * 0.97 < hi)
    for m in (10, 12, 15, 20, 25, 30, 35):
        for kk in (0, 1, 2, 3):
            k = np.minimum(D["K"][:, m], 3); Y = resultado(D, m, "otro1T"); s = b & (k == kk)
            n1, n2 = int((s & (per <= 1)).sum()), int((s & (per == 2)).sum())
            if n1 < 60: continue
            p1 = Y[s & (per <= 1)].mean(); p2 = Y[s & (per == 2)].mean() if n2 else float("nan")
            tabA.append(dict(over25=nm, m=m, k=kk, p=round(100 * p1, 1), n=n1, pCiego=round(100 * p2, 1), nCiego=n2, justa=round(1 / p1, 2), minima=round(1.05 / p1, 2)))
for r in tabA: print(r)
OUT["porCuotaOver25"] = tabA
# (b) por % gol 1T de la liga (dato previo, calculado con partidos anteriores)
tabB = []
print("== (b) Por % de partidos con gol 1T de la liga (todas las ligas) ==")
for lo, hi, nm in ((0, .66, "<66%"), (.66, .72, "66-72%"), (.72, .76, "72-76%"), (.76, 1.01, ">=76%")):
    b = (D["lg1"] >= lo) & (D["lg1"] < hi)
    for m in (10, 12, 15, 20, 25, 30, 35):
        for kk in (0, 1, 2, 3):
            k = np.minimum(D["K"][:, m], 3); Y = resultado(D, m, "otro1T"); s = b & (k == kk)
            n1, n2 = int((s & (per <= 1)).sum()), int((s & (per == 2)).sum())
            if n1 < 60: continue
            p1 = Y[s & (per <= 1)].mean(); p2 = Y[s & (per == 2)].mean() if n2 else float("nan")
            tabB.append(dict(liga1T=nm, m=m, k=kk, p=round(100 * p1, 1), n=n1, pCiego=round(100 * p2, 1), nCiego=n2, justa=round(1 / p1, 2), minima=round(1.05 / p1, 2)))
for r in tabB: print(r)
OUT["porLiga1T"] = tabB
# (c) regla 2 goles con mercado estricto recalibrado en L+C
print("== (c) 2 goles hacia el min 20/22/25: otro gol 1T, mercado estricto calibrado con L y con L+C ==")
lamA = np.where(P["A"], P["lamA"], np.nan)
regl = []
for nmF, mskF in (("F_aprend", P["A"] & (per == 0)), ("F_aprend+elec", P["A"] & (per <= 1))):
    F = factor_F(D, lamA, RESTO, mskF, "otro")
    for m in (20, 22, 25):
        k = D["K"][:, m]; Y = resultado(D, m, "otro1T"); pm = precios(lamA, RESTO, F, m, k, "otro1T"); od = 1 / (pm * MARGEN)
        s = P["A"] & (k == 2)
        p = Y[s & (per <= 1)].mean(); cmin = 1.05 / p
        for nmR, cond in (("cuota>=minima", od >= cmin), ("todas", np.ones(len(od), bool))):
            T = s & (per == 2) & cond; ret = Y[T] * od[T] - 1
            r = dict(F=nmF, m=m, regla=nmR, pLC=round(100 * p, 1), minima=round(cmin, 2), apuestas=int(T.sum()), acierto=round(100 * Y[T].mean(), 1), cuotaMed=round(float(od[T].mean()), 2),
                     roi=round(100 * ret.mean(), 1), ee=round(100 * ret.std() / math.sqrt(T.sum()), 1), F2=round(float(F[2, m]), 3), **BU.cobertura(D["d"][T], ret))
            regl.append(r); print(r)
OUT["regla2goles"] = regl
json.dump(OUT, open(sys.argv[2], "w"), ensure_ascii=False, default=float)
