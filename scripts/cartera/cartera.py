"""Cartera prepartido + directo, re-elegida cada temporada SOLO con el pasado, y juzgada mes a mes.

Estrategias candidatas (todas a 100 € por apuesta):
  PRE  · Valor Bet365 contra Pinnacle (1X2 y más/menos 2.5), umbral 3 % y 5 %          [cuota real]
  DIR1 · Gol en la 1ª parte con 0-0, partidos 70-75 % / 75 %+ según Bet365, entrando a 1.44 / 1.50 / 1.60
         (minuto real de cada gol; cuota en directo estimada con la curva real y 6 % de margen)
  DIR2 · Gol (o 2+ goles) en la 2ª parte según el marcador al descanso y los goles esperados   [cuota estimada]
  MIX  · Prepartido + directo: valor prepartido en «más de 2.5» y, si llega 0-0 al descanso, NO se cubre
         (se mide aparte cuánto se gana con partidos de valor que llegan 0-0 y luego marcan)
  TEN  · Tenis: mejor cuota entre 23 casas por encima de la probabilidad justa (4 % / 6 %)       [cuota real]
  EEUU · NBA/NHL/MLB/NFL: cada grupo de un rasgo (favorito, local, movimiento de línea...)    [precio de cierre]
Cada 1 de julio se eligen las candidatas con ROI acumulado > 1 % y 300+ apuestas en TODO lo anterior.
Uso: python3 -I cartera.py <carpeta_fd> <carpeta_transfermarkt> <carpeta_hf> <salida.json>
"""
import contextlib, csv, glob, io, json, math, os, runpy, sys
from collections import defaultdict
from datetime import datetime
FD, TM, HF, OUT = sys.argv[1:5]
aqui = os.path.dirname(os.path.abspath(__file__))
def run(script, args):
    old = sys.argv; sys.argv = [script] + args
    with contextlib.redirect_stdout(io.StringIO()):
        ns = runpy.run_path(os.path.join(aqui, "..", script))
    sys.argv = old; return ns
bets = []   # (fecha datetime, estrategia, beneficio, ok)
# ---- PRE (valor) ----
an = run("anios/mensual.py", [FD, "/tmp/_c1.json"])
for x in an["P"]:
    if x[4] != "Bet365 apertura" or x[5] > 10: continue
    v = x[5] * x[6] - 1
    for u in (0.03, 0.05):
        if v >= u:
            tipo = "1X2" if x[3] in ("1", "X", "2") else "más/menos 2.5"
            bets.append((x[0], f"PRE · valor {tipo} ≥{int(u*100)} %", (x[5] - 1) * 100 if x[7] else -100, x[7]))
# ---- DIR1 (gol 1ª parte, minutos reales) ----
db = run("directo/directo_bet365.py", [FD, TM, "/tmp/_c2.json"])
p_live, share = db["p_live"], db["share"]
for x in db["partidos"]:
    p1 = 1 - math.exp(-x["lam"] * share)
    banda = "75 %+" if p1 >= .75 else ("70-75 %" if p1 >= .70 else None)
    if not banda: continue
    for obj in (1.44, 1.50, 1.60):
        for m in range(0, 41):
            c = 1 / (p_live(x["lam"], m) * 1.06)
            if c >= obj: break
        else: continue
        if any(mm <= m for mm in x["mins"]): continue
        ok = any(m < mm <= 45 for mm in x["mins"])
        bets.append((x["d"], f"DIR · gol 1ª parte · {banda} · entrar a {obj:.2f}", (c - 1) * 100 if ok else -100, ok))
# ---- DIR2 (2ª parte según el descanso) y MIX ----
def f(x):
    try: v = float(x); return v if v > 1 else None
    except (TypeError, ValueError): return None
def fecha(s):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try: return datetime.strptime(s, fmt)
        except ValueError: pass
def pc(l, k): return sum(math.exp(-l) * l ** j / math.factorial(j) for j in range(k + 1))
lam_de = an.get("lam_de") or None
def lam_ou(O, U):
    p = (1 / O) / (1 / O + 1 / U); lo, hi = 0.1, 8.0
    for _ in range(40):
        mm = (lo + hi) / 2
        if 1 - pc(mm, 2) < p: lo = mm
        else: hi = mm
    return (lo + hi) / 2
for path in glob.glob(os.path.join(FD, "*_*.csv")):
    if os.path.basename(path).startswith("new_"): continue
    for r in csv.DictReader(open(path, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", "")); O, U = f(r.get("B365>2.5")), f(r.get("B365<2.5"))
        try: hg, ag, hh, ha = int(r["FTHG"]), int(r["FTAG"]), int(r["HTHG"]), int(r["HTAG"])
        except (KeyError, ValueError): continue
        if not (d and O and U): continue
        lam = lam_ou(O, U); l2 = lam * 0.549; g1 = hh + ha; g2 = hg + ag - g1
        lb = "<2.4" if lam < 2.4 else ("2.4-2.9" if lam < 2.9 else "2.9+")
        marc = f"{hh}-{ha}" if g1 <= 2 else "3+ goles"
        for k, ok, p in ((0, g2 > 0, 1 - pc(l2, 0)), (1, g2 > 1, 1 - pc(l2, 1))):
            c = max(1.01, 1 / (p * 1.06))
            bets.append((d, f"DIR · 2ª parte más de {k}.5 · descanso {marc} · goles esp. {lb}", (c - 1) * 100 if ok else -100, ok))
        # MIX: valor prepartido en más de 2.5 (contra Pinnacle) que llega 0-0 al descanso -> se apuesta en directo «gol en la 2ª parte»
        so, su = f(r.get("P>2.5")), f(r.get("P<2.5"))
        if so and su and g1 == 0:
            po = (1 / so) / (1 / so + 1 / su)
            if O * po - 1 >= 0.0:
                p = 1 - pc(l2, 0); c = max(1.01, 1 / (p * 1.06))
                bets.append((d, "MIX · prepartido con valor en más 2.5 que llega 0-0 → gol en la 2ª parte", (c - 1) * 100 if g2 > 0 else -100, g2 > 0))
# ---- Tenis y EE. UU. ----
md = run("multideporte/multideporte.py", [HF, "/tmp/_c3.json"])
for x in md["apuestas"]:
    d = datetime.strptime(x["fecha"][:10], "%Y-%m-%d")
    if x["dep"] in ("Caballos", "eSports", "Props jugadores"): continue
    for c, v in x["g"].items():
        bets.append((d, f"{x['dep']} · {x['mercado']} · {c}={v}", x["benef"], x["ok"]))
for f_ in glob.glob(os.path.join(HF, "tenis", "*.csv")):
    for r in csv.DictReader(open(f_)):
        try: wp = float(r["winner_close_prob"]); wb = float(r["winner_best_close_odds"]); lb_ = float(r["loser_best_close_odds"])
        except (ValueError, KeyError): continue
        if "W/O" in r["score"]: continue
        d = datetime.strptime(r["start_time_utc"][:10], "%Y-%m-%d")
        for odd, p, ok in ((wb, wp, True), (lb_, 1 - wp, False)):
            for u in (0.04, 0.06):
                if odd * p - 1 >= u and odd <= 10: bets.append((d, f"TEN · mejor cuota ≥{int(u*100)} % sobre el precio justo", (odd - 1) * 100 if ok else -100, ok))
bets.sort(key=lambda x: x[0])
# ---- walk-forward por temporada ----
estr = sorted({b[1] for b in bets})
inicio = [datetime(y, 7, 1) for y in range(2020, 2027)]
mens = defaultdict(lambda: defaultdict(float)); elegidas = {}; nmes = defaultdict(int)
for i, ini in enumerate(inicio):
    fin = inicio[i + 1] if i + 1 < len(inicio) else datetime(2027, 7, 1)
    acc = defaultdict(lambda: [0, 0.0])
    for b in bets:
        if b[0] >= ini: break
        a = acc[b[1]]; a[0] += 1; a[1] += b[2]
    sel = sorted(k for k, (n, s) in acc.items() if n >= 300 and s / n > 1)
    elegidas[ini.strftime("%Y-%m")] = sel
    S = set(sel)
    for b in bets:
        if ini <= b[0] < fin and b[1] in S:
            m = b[0].strftime("%Y-%m"); mens[m][b[1]] += b[2]; nmes[m] += 1
meses = {m: dict(apuestas=nmes[m], beneficio=round(sum(v.values())), porEstrategia={k: round(v_) for k, v_ in sorted(v.items(), key=lambda kv: kv[1])}) for m, v in sorted(mens.items())}
tot = sum(v["beneficio"] for v in meses.values()); n = sum(v["apuestas"] for v in meses.values())
pos = [v["beneficio"] for v in meses.values() if v["beneficio"] > 0]; neg = [v["beneficio"] for v in meses.values() if v["beneficio"] < 0]
por_e = defaultdict(lambda: [0, 0.0])
for m, v in mens.items():
    for k, x in v.items(): por_e[k][1] += x
for i, ini in enumerate(inicio):
    fin = inicio[i + 1] if i + 1 < len(inicio) else datetime(2027, 7, 1)
    S = set(elegidas[ini.strftime("%Y-%m")])
    for b in bets:
        if ini <= b[0] < fin and b[1] in S: por_e[b[1]][0] += 1
out = dict(estrategiasCandidatas=len(estr), apuestasPosibles=len(bets), elegidasPorTemporada=elegidas,
           total=dict(apuestas=n, beneficio=tot, roi=round(tot / n, 2) if n else None, mesesPositivos=len(pos), mesesNegativos=len(neg),
                      gananciaMediaMesBueno=round(sum(pos) / len(pos)) if pos else 0, perdidaMediaMesMalo=round(sum(neg) / len(neg)) if neg else 0),
           porEstrategia={k: dict(apuestas=v[0], beneficio=round(v[1]), roi=round(v[1] / v[0], 2) if v[0] else None) for k, v in sorted(por_e.items(), key=lambda kv: -kv[1][1])},
           meses=meses)
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
print(f"candidatas {len(estr)} · apuestas posibles {len(bets):,}")
for t, s in elegidas.items(): print(" ", t, len(s), s[:8])
print("TOTAL", out["total"])
for k, v in list(out["porEstrategia"].items())[:12] + list(out["porEstrategia"].items())[-6:]: print("  ", k, v)
print(" ".join(f"{m[2:]}:{v['beneficio']:+d}" for m, v in meses.items()))
