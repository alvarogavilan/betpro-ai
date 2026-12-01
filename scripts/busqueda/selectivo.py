"""Solo las 2-4 apuestas más claras de cada día, 100 € cada una.
A) Empate con valor: Bet365 al cierre frente a lo justo (Betfair Exchange al cierre; antes de 2024-25 Pinnacle al cierre).
   Se ordenan por ventaja y se cogen las mejores del día.
B) Gol en la 1ª parte (método de los avisos) con cuota en directo sacada de Bet365, mejores del día por probabilidad
   o por ventaja sobre Bet365.  Uso: python3 selectivo.py <carpeta_fd> <fc.json> <salida.json>"""
import csv, glob, os, sys, json, math, runpy
from collections import defaultdict
FD, FCF, OUT = sys.argv[1:4]
def f(x):
    try: v = float(x); return v if v > 1 else None
    except Exception: return None
E = []
for fn in glob.glob(os.path.join(FD, "*_*.csv")):
    if os.path.basename(fn).startswith("new"): continue
    div = os.path.basename(fn).split("_")[0]
    for r in csv.DictReader(open(fn, encoding="utf-8-sig", errors="ignore")):
        try:
            d, m, y = r["Date"].split("/"); y = int(y) + (2000 if len(y) == 2 else 0); fecha = y * 10000 + int(m) * 100 + int(d)
            fh, fa = int(r["FTHG"]), int(r["FTAG"])
        except Exception: continue
        ob = [f(r.get(k)) for k in ("B365CH", "B365CD", "B365CA")]
        for ref in ("BFEC", "PSC"):
            orf = [f(r.get(ref + k)) for k in "HDA"]
            if None not in orf: break
        if None in ob or None in orf: continue
        pj = (1 / orf[1]) / sum(1 / v for v in orf)
        E.append(dict(div=div, f=fecha, p=f"{r['HomeTeam']} - {r['AwayTeam']}", o=ob[1], v=ob[1] * pj - 1, ok=fh == fa))
def dias(sel, maxdia, clave, orden, stake=100):
    por = defaultdict(list)
    for c in sel: por[c["f"]].append(c)
    D = {}
    for fch, v in sorted(por.items()):
        v = sorted(v, key=lambda c: -c[orden])[:maxdia]
        g = sum(stake * (c[clave] - 1) if c["ok"] else -stake for c in v)
        D[f"{str(fch)[:4]}-{str(fch)[4:6]}-{str(fch)[6:]}"] = [len(v), sum(c["ok"] for c in v), round(g)]
    return D
def resumen(D, desde=None):
    it = [(k, v) for k, v in D.items() if not desde or k >= desde]
    n = sum(v[0] for _, v in it); w = sum(v[1] for _, v in it); g = sum(v[2] for _, v in it)
    meses = defaultdict(int); [meses.__setitem__(k[:7], meses[k[:7]] + v[2]) for k, v in it]
    return dict(apuestas=n, acierto=round(100 * w / max(1, n), 1), beneficio=g, roi=round(100 * g / max(1, 100 * n), 1), dias=len(it),
                diasPositivos=sum(1 for _, v in it if v[2] > 0), diasNegativos=sum(1 for _, v in it if v[2] < 0),
                mesesPositivos=sum(1 for v in meses.values() if v > 0), mesesTotales=len(meses), meses=dict(sorted(meses.items())))
R = {}
print("A) EMPATE CON VALOR (100 € por apuesta)")
for e in (0.0, 0.02, 0.04):
    for mx in (2, 4):
        sel = [c for c in E if c["v"] >= e and 2.0 <= c["o"] < 4.5]
        D = dias(sel, mx, "o", "v")
        t, a = resumen(D), resumen(D, "2026-01-01")
        R[f"empate|{e}|{mx}"] = dict(total=t, a2026=a, d=D)
        print(f"  ventaja ≥{int(e*100)} %, máx {mx}/día: {t['apuestas']} ap · {t['acierto']} % · {t['beneficio']:+,} € ({t['roi']:+} %) · meses +{t['mesesPositivos']}/{t['mesesTotales']} | 2026: {a['apuestas']} ap {a['beneficio']:+,} € ({a['roi']:+} %)")
# B) gol 1ª parte, reutiliza el cruce de afinado.py
sys.argv = ["x", FCF, FD, "/dev/null"]
import io, contextlib
with contextlib.redirect_stdout(io.StringIO()): g = runpy.run_path(os.path.join(os.path.dirname(__file__), "../metodo_goles/afinado.py"))
con = g["con"]; M0 = 12
B = []
for c in con:
    m = c["mE"]
    if m is None or (c["m1"] and c["m1"][0] < m): continue
    B.append(dict(f=c["f"], o=1.5, ok=bool(c["m1"]), prob=c["prob"], v=c["prob"] - c["pm12"], apta=g["LG1"][c["li"]] >= .74))
print("\nB) GOL EN LA 1ª PARTE a 1.50 con cuota sacada de Bet365 (100 € por apuesta)")
for nombre, filtro, orden in (("método ≥ 66 % + liga apta", lambda c: c["prob"] >= .66 and c["apta"], "prob"), ("método ≥ 70 % + liga apta", lambda c: c["prob"] >= .70 and c["apta"], "prob"),
                              ("método ≥ 66 %, mejores por probabilidad", lambda c: c["prob"] >= .66, "prob"), ("mayor ventaja sobre Bet365", lambda c: c["v"] >= 0, "v")):
    for mx in (2, 4):
        D = dias([c for c in B if filtro(c)], mx, "o", orden); t, a = resumen(D), resumen(D, "2026-01-01")
        R[f"gol1t|{nombre}|{mx}"] = dict(total=t, a2026=a)
        print(f"  {nombre}, máx {mx}/día: {t['apuestas']} ap · {t['acierto']} % · {t['beneficio']:+,} € ({t['roi']:+} %) | 2026: {a['apuestas']} ap {a['beneficio']:+,} € ({a['roi']:+} %)")
json.dump(R, open(OUT, "w"), ensure_ascii=False)
