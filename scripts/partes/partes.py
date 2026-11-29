"""Patrones «lo que pasa en la 1ª parte -> lo que pasa en el partido», con validación a ciegas.

GOLES (football-data, 55.000 partidos con cuota Bet365, 2019-2026): para cada marcador al descanso y cada
franja de goles esperados (según Bet365 antes del partido) se mide cuántas veces se cumple cada mercado del
partido (más/menos N goles, gol en la 2ª parte, hándicap asiático del que gana al descanso...). Se compara con
la cuota que pondría la casa en directo (modelo de Poisson con la cuota real de antes del partido y la parte
real de goles de la 2ª mitad, 6 % de margen). Entrenamiento 2019-2022, prueba 2022-2026.
TARJETAS (Transfermarkt, minuto de cada tarjeta, ~86.000 partidos): tarjetas en la 1ª parte -> total del
partido. No hay cuotas de tarjetas: se da el acierto y la cuota mínima para ganar.
Uso: python3 -I partes.py <carpeta_fd> <carpeta_transfermarkt> <salida.json>
"""
import csv, glob, json, math, os, sys
from collections import defaultdict
from datetime import datetime
FD, TM, OUT = sys.argv[1:4]
MARGEN = 1.06
def f(x):
    try: v = float(x); return v if v > 1 else None
    except (TypeError, ValueError): return None
def fecha(s):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try: return datetime.strptime(s, fmt)
        except ValueError: pass
def pc(l, k): return sum(math.exp(-l) * l ** j / math.factorial(j) for j in range(k + 1))
def lam_de(O, U):
    p = (1 / O) / (1 / O + 1 / U); lo, hi = 0.1, 8.0
    for _ in range(40):
        m = (lo + hi) / 2
        if 1 - pc(m, 2) < p: lo = m
        else: hi = m
    return (lo + hi) / 2
def poisson_diff_ge(l1, l2, k):   # P(X1 - X2 >= k), X ~ Poisson
    p = 0.0
    for a in range(12):
        for b in range(12):
            if a - b >= k: p += math.exp(-l1) * l1 ** a / math.factorial(a) * math.exp(-l2) * l2 ** b / math.factorial(b)
    return p

# ---------------- GOLES ----------------
filas = []
for path in glob.glob(os.path.join(FD, "*_*.csv")):
    if os.path.basename(path).startswith("new_"): continue
    for r in csv.DictReader(open(path, encoding="utf-8-sig", errors="replace")):
        d = fecha(r.get("Date", "")); O, U = f(r.get("B365>2.5")), f(r.get("B365<2.5")); H, A = f(r.get("B365H")), f(r.get("B365A"))
        try: hg, ag, hh, ha = int(r["FTHG"]), int(r["FTAG"]), int(r["HTHG"]), int(r["HTAG"])
        except (KeyError, ValueError): continue
        if d and O and U and H and A: filas.append((d, lam_de(O, U), hh, ha, hg, ag, H, A))
tr = [x for x in filas if x[0] < datetime(2022, 7, 1)]
share2 = sum((x[4] + x[5] - x[2] - x[3]) for x in tr) / sum(x[1] for x in tr)  # goles 2ª parte / goles esperados
def lb(l): return "goles esp. <2.4" if l < 2.4 else ("2.4-2.9" if l < 2.9 else "2.9+")
pat = defaultdict(lambda: {"entreno": [0, 0, 0.0, 0.0], "prueba": [0, 0, 0.0, 0.0]})   # n, aciertos, suma prob casa, beneficio
for d, lam, hh, ha, hg, ag, H, A in filas:
    per = "entreno" if d < datetime(2022, 7, 1) else "prueba"
    g1 = hh + ha; g2 = hg + ag - g1; l2 = lam * share2
    # reparto de la 2ª parte entre local y visitante según el 1X2 de Bet365
    ph = (1 / H) / (1 / H + 1 / A); l2h, l2a = l2 * ph, l2 * (1 - ph)
    mk = []
    for k in (0, 1, 2):   # «al menos k+1 goles más en la 2ª parte» y «como mucho k goles en la 2ª parte»
        mk.append((f"2ª parte: más de {k}.5 goles", g2 > k, 1 - pc(l2, k)))
        mk.append((f"2ª parte: menos de {k + 1}.5 goles", g2 <= k + 1, pc(l2, k + 1)))
    if hh != ha:   # el que gana al descanso
        dif = abs(hh - ha); lw, ll = (l2h, l2a) if hh > ha else (l2a, l2h)
        mk.append(("El que gana al descanso no pierde", (hg - ag) * (1 if hh > ha else -1) >= 0, poisson_diff_ge(lw, ll, -dif)))
        mk.append(("El que gana al descanso gana el partido", (hg - ag) * (1 if hh > ha else -1) > 0, poisson_diff_ge(lw, ll, 1 - dif)))
    else:
        mk.append(("Empate al descanso -> hay ganador", hg != ag, 1 - sum(math.exp(-l2h) * l2h ** a / math.factorial(a) * math.exp(-l2a) * l2a ** a / math.factorial(a) for a in range(12))))
    for mercado, ok, pcasa in mk:
        cuota = 1 / (pcasa * MARGEN) if pcasa > 0 else None
        if not cuota or cuota < 1.01: cuota = 1.01
        for k in ((f"{hh}-{ha} al descanso" if g1 <= 3 else "4+ goles al descanso", mercado, "*"), (f"{hh}-{ha} al descanso" if g1 <= 3 else "4+ goles al descanso", mercado, lb(lam)),
                  (f"{g1} goles al descanso" if g1 <= 3 else "4+ goles al descanso", mercado, "*")):
            s_ = pat[k][per]; s_[0] += 1; s_[1] += ok; s_[2] += pcasa; s_[3] += (cuota - 1) * 100 if ok else -100
def fmt(v):
    n, w, pcs, b = v
    return dict(apuestas=n, acierto=round(100 * w / n, 1) if n else None, esperaCasa=round(100 * pcs / n, 1) if n else None,
                fallaUnoDeCada=round(n / (n - w), 1) if n > w else None, cuotaMinima=round(n / w, 3) if w else None, roi=round(b / n, 2) if n else None)
goles = []
for k, v in pat.items():
    a, b = v["entreno"], v["prueba"]
    if a[0] < 300 or b[0] < 150: continue
    goles.append(dict(situacion=" · ".join(x for x in k if x != "*"), entreno=fmt(a), prueba=fmt(b)))
casi = sorted([g for g in goles if g["entreno"]["acierto"] >= 90 and g["prueba"]["acierto"] >= 90], key=lambda g: -g["prueba"]["acierto"])
ventaja = sorted([g for g in goles if g["entreno"]["roi"] > 2 and g["prueba"]["roi"] > 0], key=lambda g: -g["prueba"]["roi"])
supera = sorted(goles, key=lambda g: -(g["prueba"]["acierto"] - g["prueba"]["esperaCasa"]))

# ---------------- TARJETAS ----------------
tarj = defaultdict(lambda: [0, 0]); g_ok = set()
for r in csv.DictReader(open(os.path.join(TM, "games.csv"))):
    if r["competition_type"] in ("domestic_league", "domestic_cup"): g_ok.add(r["game_id"])
for r in csv.DictReader(open(os.path.join(TM, "game_events.csv"))):
    if r["type"] == "Cards" and r["game_id"] in g_ok and r["minute"].isdigit() and "ellow" in r["description"] + "ed":
        t = tarj[r["game_id"]]; m = int(r["minute"])
        if m <= 45: t[0] += 1
        elif m <= 90: t[1] += 1
for gid in g_ok:
    tarj.setdefault(gid, [0, 0])
cond = defaultdict(lambda: defaultdict(lambda: [0, 0]))
for gid, (a, b) in tarj.items():
    k = f"{min(a, 5)}{'+' if a >= 5 else ''} tarjetas en la 1ª parte"
    tot = a + b
    for linea in (1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5):
        cond[k][f"más de {linea}"][0] += 1; cond[k][f"más de {linea}"][1] += tot > linea
        cond[k][f"menos de {linea}"][0] += 1; cond[k][f"menos de {linea}"][1] += tot < linea
    cond[k]["alguna tarjeta en la 2ª parte"][0] += 1; cond[k]["alguna tarjeta en la 2ª parte"][1] += b > 0
tarjetas = {k: {m: dict(partidos=n, acierto=round(100 * w / n, 1), cuotaMinima=round(n / w, 3) if w else None) for m, (n, w) in v.items()} for k, v in sorted(cond.items())}
media = sum(b for a, b in tarj.values()) / len(tarj)
out = dict(partidosGoles=len(filas), parteGoles2T=round(share2, 3), situacionesGoles=len(goles), casiNuncaFallaGoles=casi[:40],
           superanALaCasa=supera[:30], conBeneficioAciegas=ventaja[:30], partidosTarjetas=len(tarj), tarjetas2TMedia=round(media, 2), tarjetas=tarjetas)
json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
print(f"partidos {len(filas)} · situaciones {len(goles)} · parte 2T {share2:.3f}")
print("== Casi nunca falla (>=90 % entreno y prueba):")
for g in casi[:20]: print(f"   {g['situacion']}: {g['entreno']['acierto']}% -> {g['prueba']['acierto']}% (falla 1/{g['prueba']['fallaUnoDeCada']}) · casa espera {g['prueba']['esperaCasa']}% · cuota mín {g['prueba']['cuotaMinima']} · ROI estimado {g['prueba']['roi']}")
print("== Donde la realidad supera a la casa (prueba):")
for g in supera[:15]: print(f"   {g['situacion']}: real {g['prueba']['acierto']}% vs casa {g['prueba']['esperaCasa']}% · entreno {g['entreno']['acierto']} vs {g['entreno']['esperaCasa']} · ROI prueba {g['prueba']['roi']} (entreno {g['entreno']['roi']}) · n {g['prueba']['apuestas']}")
print("== Con beneficio en entreno y a ciegas:")
for g in ventaja[:15]: print(f"   {g['situacion']}: ROI {g['entreno']['roi']} -> {g['prueba']['roi']} · acierto {g['prueba']['acierto']}% · n {g['prueba']['apuestas']}")
print("== Tarjetas (partidos", len(tarj), "):")
for k, v in tarjetas.items(): print("  ", k, v["más de 2.5"]["partidos"], "| " + " · ".join(f"{m}: {x['acierto']}%" for m, x in v.items() if m in ("más de 2.5", "más de 3.5", "más de 4.5", "menos de 5.5", "menos de 6.5", "alguna tarjeta en la 2ª parte")))
