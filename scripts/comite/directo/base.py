"""Construye la base de partidos para el análisis en directo (comité).
- Partidos de fc.json con minutos de gol coherentes (nº de minutos == goles finales).
- Une cuotas Bet365 O/U 2.5 de football-data (fecha + local normalizado) -> lambda de mercado prepartido.
- Rasgos SOLO con partidos anteriores: % gol 1ª parte de liga, equipos (temporada y últimos 10), media goles 1T.
Uso: python3 -I base.py <fc.json> <dir_fd> <salida.pkl>"""
import json, math, re, sys, unicodedata, csv, glob, os, pickle
from collections import defaultdict, deque
FC, FD, OUT = sys.argv[1:4]
fc = json.load(open(FC, encoding="utf-8"))
def n_(x): return re.sub(r"[^a-z0-9]+", " ", unicodedata.normalize("NFKD", str(x)).encode("ascii", "ignore").decode().lower()).strip()
EQ = [n_(n) for n, l in fc["equipos"]]
LIG = [f"{l['pais']} - {l['nombre']}" for l in fc["ligas"]]

def lam_from_over(p):
    lo, hi = 0.05, 8.0
    for _ in range(60):
        m = (lo + hi) / 2
        if 1 - math.exp(-m) * (1 + m + m * m / 2) < p: lo = m
        else: hi = m
    return (lo + hi) / 2

# --- cuotas football-data
odds = {}
for f in glob.glob(os.path.join(FD, "*.csv")):
    if os.path.basename(f).startswith("new"): continue
    with open(f, encoding="utf-8-sig", errors="ignore") as fh:
        for r in csv.DictReader(fh):
            try:
                d = r["Date"]; dd, mm, yy = d.split("/"); yy = int(yy); yy = yy + 2000 if yy < 100 else yy
                key = (yy * 10000 + int(mm) * 100 + int(dd), n_(r["HomeTeam"]))
            except Exception: continue
            oo = ou = None
            for a, b in (("B365C>2.5", "B365C<2.5"), ("B365>2.5", "B365<2.5"), ("AvgC>2.5", "AvgC<2.5"), ("Avg>2.5", "Avg<2.5")):
                try:
                    oo, ou = float(r[a]), float(r[b])
                    if oo > 1 and ou > 1: break
                except Exception: oo = ou = None
            if not oo: continue
            p = (1 / oo) / (1 / oo + 1 / ou)
            odds[key] = (lam_from_over(p), os.path.basename(f).split("_")[0], 1/oo + 1/ou)
# indice por fecha para emparejado difuso
by_date = defaultdict(list)
for (d, h), v in odds.items(): by_date[d].append((h, v))
def match_odds(d, h):
    if (d, h) in odds: return odds[(d, h)]
    best = None
    tok = set(h.split()) - {"fc", "afc", "cf", "sc", "ac", "fk", "sv", "us", "cd", "ud", "rc", "real", "club", "de", "city", "united", "town"}
    for hh, v in by_date.get(d, []):
        t2 = set(hh.split())
        if tok & t2 or hh in h or h in hh:
            if best is not None: return None   # ambiguo
            best = v
    return best

P = []
for p in fc["partidos"]:
    if p[4] is None or p[8] is None: continue
    ms = [int(x) for x in p[8].split(",")] if p[8] else []
    if len(ms) != p[6] + p[7]: continue
    g1 = p[4] + p[5]
    if any(m > 60 for m in ms[:g1]) or any(m < 46 for m in ms[g1:]): continue
    P.append(p)
P.sort(key=lambda p: p[1])
print("partidos con minutos coherentes", len(P))

def season(d, li):
    # temporada: julio-junio; ligas de año natural (dates se tratan igual: corte en julio aproxima)
    y, m = d // 10000, (d // 100) % 100
    return y if m >= 7 else y - 1

LGst = defaultdict(lambda: [0, 0, 0.0, 0.0])   # n, con gol 1T, goles 1T, goles FT
TMall = defaultdict(lambda: deque(maxlen=10)); TMseas = defaultdict(lambda: [0, 0, 0.0]); TMg = defaultdict(lambda: deque(maxlen=20))
rows = []; nm = 0
for p in P:
    li, d, h, a, hh, ha, fh, fa, s = p
    g1 = hh + ha; ms = [int(x) for x in s.split(",")] if s else []
    m1 = [min(x, 46) if x > 45 else x for x in ms[:g1]]  # 46 = descuento 1T
    m2 = ms[g1:]
    se = season(d, li)
    L = LGst[li]
    o = match_odds(d, n_(fc["equipos"][h][0]))
    if o: nm += 1
    ra, rb = TMall[h], TMall[a]; sa, sb = TMseas[(h, se)], TMseas[(a, se)]
    ga, gb = TMg[h], TMg[a]
    feat = dict(
        li=li, d=d, h=h, a=a, g1=g1, gft=fh + fa, m1=m1, m2=m2, lgN=L[0],
        lg1=(L[1] / L[0]) if L[0] else None, lgG1=(L[2] / L[0]) if L[0] else None, lgG=(L[3] / L[0]) if L[0] else None,
        nA=len(ra), nB=len(rb),
        r10=((sum(x[0] for x in ra) / len(ra) + sum(x[0] for x in rb) / len(rb)) / 2) if ra and rb else None,
        g10=((sum(x[1] for x in ra) / len(ra) + sum(x[1] for x in rb) / len(rb)) / 2) if ra and rb else None,
        gft20=((sum(ga) / len(ga) + sum(gb) / len(gb)) / 2) if ga and gb else None,
        sN=min(sa[0], sb[0]), s1=((sa[1] / sa[0] + sb[1] / sb[0]) / 2) if sa[0] and sb[0] else None,
        sG1=((sa[2] / sa[0] + sb[2] / sb[0]) / 2) if sa[0] and sb[0] else None,
        lamM=o[0] if o else None, fdDiv=o[1] if o else None)
    rows.append(feat)
    e = g1 > 0
    L[0] += 1; L[1] += e; L[2] += g1; L[3] += fh + fa
    for t in (h, a):
        TMall[t].append((e, g1)); TMg[t].append(fh + fa)
        S = TMseas[(t, se)]; S[0] += 1; S[1] += e; S[2] += g1
print("con cuota O/U Bet365/Avg", nm)
pickle.dump(dict(rows=rows, ligas=LIG), open(OUT, "wb"))
