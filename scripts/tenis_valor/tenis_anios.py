"""Tenis 2020-2026 (tennis-data.co.uk, ATP + WTA): valor de Bet365 contra Pinnacle, re-elegido CADA AÑO solo con los
años anteriores (walk-forward) y aplicado a ciegas al siguiente. Además, reglas fijas en todos los años y banca.
Nota: en los archivos de 2026 Pinnacle solo aparece en enero.
Uso: python3 -I tenis_anios.py <carpeta_xlsx> <salida.json>
"""
import glob, json, os, sys, runpy, io, contextlib
from collections import defaultdict
import pandas as pd
DIR, OUT = sys.argv[1:3]
aqui = os.path.dirname(os.path.abspath(__file__))
old = sys.argv; sys.argv = ["tenis_valor.py", DIR, "/tmp/_tv.json"]
with contextlib.redirect_stdout(io.StringIO()): F = runpy.run_path(os.path.join(aqui, "tenis_valor.py"))["filas"]
sys.argv = old
def g(x): return (x["cuota"] - 1) * 100 if x["ok"] else -100
def res(sel):
    n = len(sel); b = sum(g(x) for x in sel); mm = defaultdict(float); aa = defaultdict(float)
    for x in sel: mm[x["f"].strftime("%Y-%m")] += g(x); aa[str(x["f"].year)] += g(x)
    pos = [v for v in mm.values() if v > 0]; neg = [v for v in mm.values() if v < 0]
    return dict(apuestas=n, acierto=round(100 * sum(x["ok"] for x in sel) / n, 1) if n else None, beneficio=round(b), roi=round(b / n, 2) if n else None,
                mesesPositivos=len(pos), mesesNegativos=len(neg), mediaMesBueno=round(sum(pos) / len(pos)) if pos else 0,
                mediaMesMalo=round(sum(neg) / len(neg)) if neg else 0, porAnio={k: round(v) for k, v in sorted(aa.items())}, meses={k: round(v) for k, v in sorted(mm.items())})
def anio(x): return x["f"].year if x["f"].month > 1 or x["f"].day > 10 else x["f"].year  # temporada = año natural
REGLAS = [(u, c) for u in (0.0, 0.02, 0.03, 0.05) for c in (2.0, 3.0, 5.0, 10.0)]
def sel(S, u, c): return [x for x in S if x["v"] >= u and x["cuota"] <= c]
wf = []; elegidas = {}
for y in range(2021, 2027):
    pas = [x for x in F if x["f"].year < y]; act = [x for x in F if x["f"].year == y]
    cand = {(u, c): res(sel(pas, u, c)) for u, c in REGLAS}
    ok = {k: v for k, v in cand.items() if v["apuestas"] >= 300}
    if not ok or not act: continue
    u, c = max(ok, key=lambda k: ok[k]["roi"])
    elegidas[str(y)] = f"ventaja ≥{int(u*100)} %, cuota ≤{c} (en el pasado: {ok[(u, c)]['apuestas']} ap, {ok[(u, c)]['roi']} %)"
    wf += sel(act, u, c)
fijas = {f"ventaja ≥{int(u*100)} % · cuota ≤{c}": {a: b for a, b in res(sel(F, u, c)).items() if a != "meses"} for u, c in REGLAS}
def banca(S, pct, ini=5000.0):
    B = ini; pico = B; caida = 0; aa = {}
    for x in sorted(S, key=lambda x: x["f"]):
        s = B * pct; B += s * (x["cuota"] - 1) if x["ok"] else -s
        pico = max(pico, B); caida = max(caida, (pico - B) / pico); aa[str(x["f"].year)] = round(B)
    return dict(bancaFinal=round(B), peorCaidaPct=round(100 * caida, 1), porAnio=aa)
W = res(wf)
out = dict(partidos=len(F) // 2, porAnioYCircuito={f"{t} {y}": sum(1 for x in F if x["tour"] == t and x["f"].year == y) // 2 for t in ("ATP", "WTA") for y in range(2020, 2027)},
           walkForward=W, reglaPorAnio=elegidas, bancaWalkForward={"1 %": banca(wf, 0.01), "2 %": banca(wf, 0.02)}, reglasFijas=fijas,
           porCircuito={t: {a: b for a, b in res([x for x in wf if x["tour"] == t]).items() if a != "meses"} for t in ("ATP", "WTA")})
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1, default=str)
print("partidos", out["partidos"], out["porAnioYCircuito"])
print("reglas por año:", json.dumps(elegidas, ensure_ascii=False, indent=1))
print("WALK-FORWARD", {k: v for k, v in W.items() if k != "meses"})
print("por circuito", out["porCircuito"]); print("banca", out["bancaWalkForward"])
for k, v in fijas.items(): print("  fija", k, v["apuestas"], v["roi"], v["porAnio"])
