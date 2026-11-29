"""Dos ideas del «comité»: (1) el árbitro decide las tarjetas y los goles; (2) remontadas en tenis tras el 1er set.
(1) football-data (columna Referee, ligas inglesas y escocesas): para cada árbitro, % de partidos con más de 3.5/4.5
amarillas y con más de 2.5 goles en 2019-2022; se aplica a ciegas a 2022-2026 (árbitros «tarjeteros» vs «permisivos»).
Goles con cuota real de Bet365.
(2) tenis 2025-2026 con probabilidad de cierre: si el favorito pierde el 1er set, ¿cuántas veces remonta?
Uso: python3 -I arbitro_tenis.py <carpeta_fd> <carpeta_tenis_hf> <salida.json>"""
import csv, glob, json, os, sys
from collections import defaultdict
from datetime import datetime
FD, TEN, OUT = sys.argv[1:4]
def fecha(s):
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try: return datetime.strptime(s, fmt)
        except ValueError: pass
def fl(x):
    try: return float(x)
    except (TypeError, ValueError): return None
rows = []
for p in glob.glob(os.path.join(FD, "*_*.csv")):
    if os.path.basename(p).startswith("new_"): continue
    for r in csv.DictReader(open(p, encoding="utf-8-sig", errors="replace")):
        ref = (r.get("Referee") or "").strip(); d = fecha(r.get("Date", ""))
        try: y = int(r["HY"]) + int(r["AY"]); g = int(r["FTHG"]) + int(r["FTAG"])
        except (KeyError, ValueError): continue
        if ref and d: rows.append((d, ref, y, g, fl(r.get("B365>2.5")), fl(r.get("B365<2.5"))))
corte = datetime(2022, 7, 1)
st = defaultdict(lambda: [0, 0, 0, 0])
for d, ref, y, g, o, u in rows:
    if d < corte: s = st[ref]; s[0] += 1; s[1] += y > 3.5; s[2] += y > 4.5; s[3] += g > 2.5
base = [sum(v[i] for v in st.values()) / sum(v[0] for v in st.values()) for i in (1, 2, 3)]
duros = {k for k, v in st.items() if v[0] >= 40 and v[1] / v[0] >= base[0] + 0.12}
blandos = {k for k, v in st.items() if v[0] >= 40 and v[1] / v[0] <= base[0] - 0.12}
goleadores = {k for k, v in st.items() if v[0] >= 40 and v[3] / v[0] >= base[2] + 0.08}
def pct(sel, i):
    return round(100 * sum(1 for x in sel if (x[2] > 3.5 if i == 1 else x[2] > 4.5 if i == 2 else x[3] > 2.5)) / len(sel), 1) if sel else None
te = [x for x in rows if x[0] >= corte]
A = dict(arbitros=len(st), partidosPrueba=len(te), mediaPrueba={"más de 3.5 amarillas": pct(te, 1), "más de 4.5": pct(te, 2), "más de 2.5 goles": pct(te, 3)})
for nombre, grupo in (("tarjeteros", duros), ("permisivos", blandos)):
    sel = [x for x in te if x[1] in grupo]
    A[nombre] = dict(arbitros=len(grupo), partidos=len(sel), **{"más de 3.5 amarillas": pct(sel, 1), "más de 4.5": pct(sel, 2)})
sel = [x for x in te if x[1] in goleadores and x[4]]
ben = sum((x[4] - 1) * 100 if x[3] > 2.5 else -100 for x in sel)
A["golesConArbitrosDeMuchosGoles"] = dict(arbitros=len(goleadores), apuestas=len(sel), acierto=pct(sel, 3), beneficio=round(ben), roi=round(ben / len(sel), 2) if sel else None)
# ---- tenis ----
T = defaultdict(lambda: [0, 0])
for f in glob.glob(os.path.join(TEN, "*.csv")):
    for r in csv.DictReader(open(f)):
        wp = fl(r["winner_close_prob"]); s = r["score"]
        if wp is None or any(k in s for k in ("RET", "W/O", "DEF")) or not s: continue
        sets = [x.split("(")[0].split("-") for x in s.split()]
        try: s1 = int(sets[0][0]) > int(sets[0][1])
        except (ValueError, IndexError): continue
        fav_gano = wp >= 0.5; pf = max(wp, 1 - wp)
        fav_set1 = s1 if fav_gano else not s1
        b = "favorito 50-65 %" if pf < .65 else "65-80 %" if pf < .8 else "80-90 %" if pf < .9 else "90 %+"
        k = (b, "favorito gana el 1er set" if fav_set1 else "favorito PIERDE el 1er set"); T[k][0] += 1; T[k][1] += fav_gano
tenis = {f"{a} · {b}": dict(partidos=n, favoritoGanaElPartido=round(100 * w / n, 1), cuotaMinima=round(n / w, 2) if w else None) for (a, b), (n, w) in sorted(T.items())}
json.dump(dict(arbitro=A, tenis=tenis), open(OUT, "w"), ensure_ascii=False, indent=1)
print(json.dumps(A, ensure_ascii=False, indent=1)); [print(k, v) for k, v in tenis.items()]
