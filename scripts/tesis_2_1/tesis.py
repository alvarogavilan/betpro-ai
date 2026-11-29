"""Tesis del tuit: «si la cuota 2/1 (descanso gana visitante / final gana local) es menor de 18, habrá más de 1,5 goles».
No hay cuotas de descanso/final en los datos, así que se calcula la cuota 2/1 que pondría una casa a partir de las cuotas
de cierre de Pinnacle (1X2 y más/menos 2,5) con un modelo de Poisson por mitades y el margen de la captura (Nesine ≈ 31 %).
Se mide: (1) cuántas veces hay más de 1,5 goles en el partido y en la 1ª parte; (2) si eso supera lo que ya esperaba el
mercado (si no lo supera, la regla no aporta nada); (3) dinero real: apostar más de 2,5 a la cuota de Bet365 de cierre.
Uso: python3 -I tesis.py <carpeta con CSV de football-data> <salida.json>"""
import csv, glob, json, math, os, sys
from collections import defaultdict
DIR, OUT = sys.argv[1:3]
def pois(l, k): return math.exp(-l) * l ** k / math.factorial(k)
def f(x):
    try: return float(x)
    except: return None
rows = []
for fn in sorted(glob.glob(os.path.join(DIR, "*.csv"))):
    if os.path.basename(fn).startswith("new_"): continue
    with open(fn, encoding="latin-1") as fh:
        for r in csv.DictReader(fh):
            try: hg, ag, hh, ha = int(r["FTHG"]), int(r["FTAG"]), int(r["HTHG"]), int(r["HTAG"])
            except: continue
            H, D, A = f(r.get("PSCH")) or f(r.get("AvgCH")), f(r.get("PSCD")) or f(r.get("AvgCD")), f(r.get("PSCA")) or f(r.get("AvgCA"))
            O, U = f(r.get("PC>2.5")) or f(r.get("AvgC>2.5")), f(r.get("PC<2.5")) or f(r.get("AvgC<2.5"))
            bo = f(r.get("B365C>2.5")) or f(r.get("B365>2.5"))
            if not all((H, D, A, O, U)): continue
            d = r["Date"].split("/"); y = int(d[2]); y = y + 2000 if y < 100 else y
            rows.append(dict(liga=os.path.basename(fn)[:-9] if "_" in fn else fn, fecha=y * 10000 + int(d[1]) * 100 + int(d[0]),
                             H=H, D=D, A=A, O=O, U=U, bo=bo, hg=hg, ag=ag, hh=hh, ha=ha))
print("partidos", len(rows))
SH = sum(r["hh"] + r["ha"] for r in rows) / sum(r["hg"] + r["ag"] for r in rows)    # parte de los goles que llega en la 1ª
def ajustar(r):
    s = 1 / r["H"] + 1 / r["D"] + 1 / r["A"]; ph, pa = 1 / r["H"] / s, 1 / r["A"] / s
    so = 1 / r["O"] + 1 / r["U"]; po = 1 / r["O"] / so
    lo, hi = 0.2, 8
    for _ in range(50):                      # total de goles: P(más de 2,5) del mercado
        T = (lo + hi) / 2; p = 1 - sum(pois(T, k) for k in range(3))
        lo, hi = (T, hi) if p < po else (lo, T)
    lo, hi = -0.98, 0.98
    def dif(q):
        lh, la = T * (1 + q) / 2, T * (1 - q) / 2
        P = [[pois(lh, i) * pois(la, j) for j in range(11)] for i in range(11)]
        return sum(P[i][j] for i in range(11) for j in range(11) if i > j) - sum(P[i][j] for i in range(11) for j in range(11) if i < j)
    for _ in range(40):
        q = (lo + hi) / 2
        lo, hi = (q, hi) if dif(q) < ph - pa else (lo, q)
    return T * (1 + q) / 2, T * (1 - q) / 2
def calc(lh, la):
    a1, b1, a2, b2 = lh * SH, la * SH, lh * (1 - SH), la * (1 - SH)
    p1 = [[pois(a1, i) * pois(b1, j) for j in range(8)] for i in range(8)]
    p2 = [[pois(a2, i) * pois(b2, j) for j in range(9)] for i in range(9)]
    p21 = sum(p1[i][j] * p2[k][l] for i in range(8) for j in range(8) if j > i for k in range(9) for l in range(9) if i + k > j + l)
    o15 = 1 - pois(lh + la, 0) - pois(lh + la, 1); o15_1 = 1 - pois(a1 + b1, 0) - pois(a1 + b1, 1)
    return p21, o15, o15_1
for r in rows:
    lh, la = ajustar(r); r["p21"], r["o15"], r["o15_1"] = calc(lh, la)
    r["cuota21"] = 1 / (r["p21"] * 1.31)
def grupo(sel):
    n = len(sel)
    if not n: return None
    ft = sum(r["hg"] + r["ag"] >= 2 for r in sel) / n; ht = sum(r["hh"] + r["ha"] >= 2 for r in sel) / n
    e_ft = sum(r["o15"] for r in sel) / n; e_ht = sum(r["o15_1"] for r in sel) / n
    o25 = [r for r in sel if r["bo"]]; ben = sum((r["bo"] - 1) * 100 if r["hg"] + r["ag"] >= 3 else -100 for r in o25)
    return dict(partidos=n, mas15_partido=round(100 * ft, 1), mercadoEsperaba_partido=round(100 * e_ft, 1),
                mas15_1parte=round(100 * ht, 1), mercadoEsperaba_1parte=round(100 * e_ht, 1),
                mas25_apuestas=len(o25), mas25_acierto=round(100 * sum(r["hg"] + r["ag"] >= 3 for r in o25) / len(o25), 1) if o25 else None,
                mas25_beneficio_bet365=round(ben), mas25_roi=round(ben / len(o25), 1) if o25 else None,
                cuotaJusta_mas15_1parte=round(1 / e_ht, 2))
R = dict(partidos=len(rows), parteGoles1aParte=round(SH, 3), todos=grupo(rows))
for corte in (12, 14, 16, 18, 20, 25, 35):
    R[f"2/1 < {corte}"] = grupo([r for r in rows if r["cuota21"] < corte])
    R[f"2/1 >= {corte}"] = grupo([r for r in rows if r["cuota21"] >= corte])
# por año, la regla del tuit
R["porAño (2/1 < 18)"] = {y: grupo([r for r in rows if r["cuota21"] < 18 and r["fecha"] // 10000 == y]) for y in sorted({r["fecha"] // 10000 for r in rows})}
json.dump(R, open(OUT, "w"), ensure_ascii=False, indent=1)
for k, v in R.items():
    if isinstance(v, dict) and v and "partidos" in v: print(f"{k:12s}", v)
print("POR AÑO"); [print(" ", y, v) for y, v in R["porAño (2/1 < 18)"].items()]
