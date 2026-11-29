"""¿Los tiros en directo cambian la probabilidad de gol antes del descanso? (StatsBomb, 1.551 partidos 2015/16)

Para cada partido que sigue 0-0 en el minuto m (15, 20, 25, 30) se cuentan los tiros y los tiros a puerta hasta
ese minuto y se mira si hubo gol antes del descanso. Se cruza con la cuota de antes del partido (football-data,
media del mercado más/menos 2.5) para saber qué esperaba el mercado y qué cuota en directo pondría la casa
(curva real de goles por minuto, 6 % de margen). Así se ve si «hay actividad» añade algo a lo que ya sabe la casa.
Uso: python3 -I actividad.py <sb_tiros.jsonl> <sb_fechas.json> <carpeta_fd1516> <salida.json>
"""
import csv, glob, json, math, os, re, sys, unicodedata
from collections import defaultdict
from datetime import datetime
SB, FE, FD, OUT = sys.argv[1:5]
RESTO = [1.0, 0.9912, 0.9781, 0.9613, 0.9439, 0.9235, 0.9024, 0.8814, 0.8611, 0.8414, 0.8202, 0.8004, 0.7808, 0.7583, 0.7349, 0.7139, 0.6936, 0.6721, 0.6516,
         0.6298, 0.6084, 0.5871, 0.5658, 0.5448, 0.5236, 0.5019, 0.4824, 0.4601, 0.4387, 0.415, 0.3928, 0.3713, 0.347, 0.3259, 0.3017, 0.2799, 0.259, 0.2368,
         0.2141, 0.1915, 0.1685, 0.1467, 0.1238, 0.1, 0.0749, 0.0]
def norm(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\b(fc|cf|ac|as|sc|afc|club|de|calcio|1\.|vfl|vfb|tsg|ssc|rc|ogc|stade|real|cd|ud|sd|rcd|sv|fsv|bv|borussia)\b", " ", s)
    return set(t for t in re.split(r"[^a-z0-9]+", s) if len(t) > 2)
def sim(a, b):
    A, B = norm(a), norm(b)
    return (len(A & B) / min(len(A), len(B)) if A and B else 0) + (0.5 if any(x[:4] == y[:4] for x in A for y in B) else 0)
def pc(l, k): return sum(math.exp(-l) * l ** j / math.factorial(j) for j in range(k + 1))
def lam_de(O, U):
    p = (1 / O) / (1 / O + 1 / U); lo, hi = 0.1, 8.0
    for _ in range(40):
        m = (lo + hi) / 2
        if 1 - pc(m, 2) < p: lo = m
        else: hi = m
    return (lo + hi) / 2
fd = defaultdict(list)
for p in glob.glob(os.path.join(FD, "*.csv")):
    for r in csv.DictReader(open(p, encoding="utf-8-sig", errors="replace")):
        try: d = datetime.strptime(r["Date"], "%d/%m/%Y" if len(r["Date"]) == 10 else "%d/%m/%y").strftime("%Y-%m-%d"); O, U = float(r["BbAv>2.5"]), float(r["BbAv<2.5"])
        except (ValueError, KeyError): continue
        fd[(d, int(r["FTHG"]), int(r["FTAG"]))].append((r["HomeTeam"], r["AwayTeam"], lam_de(O, U)))
fechas = json.load(open(FE))
P = []
for l in open(SB):
    x = json.loads(l); d = fechas.get(str(x["id"]))
    c = fd.get((d, x["gl"], x["gv"]), [])
    best = max(c, key=lambda t: sim(t[0], x["local"]) + sim(t[1], x["visitante"]), default=None)
    if best and sim(best[0], x["local"]) + sim(best[1], x["visitante"]) >= 0.5:
        x["lam"] = best[2]; P.append(x)
def banda_tiros(n): return "0-2 tiros" if n <= 2 else "3-4 tiros" if n <= 4 else "5-6 tiros" if n <= 6 else "7+ tiros"
def banda_pt(n): return "0 a puerta" if n == 0 else "1 a puerta" if n == 1 else "2+ a puerta"
def banda_p(p): return "gol 1ª según mercado <70 %" if p < .70 else "70 %+"
st = defaultdict(lambda: [0, 0, 0.0])
for x in P:
    p1 = 1 - math.exp(-x["lam"] * 0.441)
    for m in (15, 20, 25, 30):
        if any(g[0] == 1 and g[1] < m for g in x["goles"]): continue   # ya hubo gol
        t = [s for s in x["tiros"] if s[0] == 1 and s[1] < m]; n = len(t); pt = sum(1 for s in t if s[3])
        ok = any(g[0] == 1 and g[1] >= m for g in x["goles"])
        casa = 1 - math.exp(-x["lam"] * 0.441 * RESTO[m])
        for k in ((m, "*", "*", "*"), (m, banda_tiros(n), "*", "*"), (m, "*", banda_pt(pt), "*"), (m, banda_tiros(n), banda_pt(pt), "*"),
                  (m, "*", "*", banda_p(p1)), (m, banda_tiros(n), "*", banda_p(p1)), (m, "*", banda_pt(pt), banda_p(p1)), (m, banda_tiros(n), banda_pt(pt), banda_p(p1))):
            s = st[k]; s[0] += 1; s[1] += ok; s[2] += casa
res = []
for k, (n, w, c) in st.items():
    if n < 40: continue
    real, esp = w / n, c / n
    cuota_casa = 1 / (esp * 1.06)
    res.append(dict(minuto=k[0], tiros=k[1], aPuerta=k[2], mercado=k[3], partidos=n, golAntesDescanso=round(100 * real, 1), esperaElMercado=round(100 * esp, 1),
                    diferencia=round(100 * (real - esp), 1), cuotaMinima=round(1 / real, 2) if real else None, cuotaCasaAprox=round(cuota_casa, 2),
                    roiAprox=round(100 * (real * cuota_casa - 1), 1)))
res.sort(key=lambda o: (o["minuto"], o["tiros"], o["aPuerta"], o["mercado"]))
json.dump(dict(partidos=len(P), filas=res), open(OUT, "w"), ensure_ascii=False, indent=1)
print("partidos cruzados", len(P))
for o in res:
    if o["mercado"] == "*" or o["aPuerta"] == "*":
        print(f"min {o['minuto']} · {o['tiros']:9s} · {o['aPuerta']:10s} · {o['mercado']:26s} n={o['partidos']:4d} real {o['golAntesDescanso']:5.1f}% casa {o['esperaElMercado']:5.1f}% dif {o['diferencia']:+5.1f} · cuota casa ~{o['cuotaCasaAprox']} · ROI {o['roiAprox']:+.1f}%")
