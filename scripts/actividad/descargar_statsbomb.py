"""Descarga los eventos abiertos de StatsBomb (github.com/statsbomb/open-data, licencia de uso con atribución) de las
5 grandes ligas 2015/16 y guarda SOLO lo necesario de cada partido: minuto de cada tiro (y si fue a puerta) y de cada gol.
Uso: python3 -I descargar_statsbomb.py <salida.jsonl>
"""
import json, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
OUT = sys.argv[1]
BASE = "https://raw.githubusercontent.com/statsbomb/open-data/master/data"
COMPS = {(11, 27): "LaLiga 2015/16", (2, 27): "Premier 2015/16", (9, 27): "Bundesliga 2015/16", (12, 27): "Serie A 2015/16", (7, 27): "Ligue 1 2015/16"}
def get(url):
    for _ in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as r: return json.load(r)
        except Exception as e: err = e
    raise err
partidos = []
for (c, s), nombre in COMPS.items():
    for m in get(f"{BASE}/matches/{c}/{s}.json"):
        partidos.append((m["match_id"], nombre, m["home_team"]["home_team_name"], m["away_team"]["away_team_name"], m["home_score"], m["away_score"]))
print("partidos", len(partidos), flush=True)
def proc(p):
    mid, liga, h, a, hs, as_ = p
    ev = get(f"{BASE}/events/{mid}.json")
    tiros, goles = [], []
    for e in ev:
        t = e["type"]["name"]; per = e.get("period"); mi = e.get("minute")
        if per not in (1, 2): continue
        if t == "Shot":
            out = e["shot"]["outcome"]["name"]
            tiros.append([per, mi, e["team"]["name"] == h, out in ("Goal", "Saved", "Saved To Post")])
            if out == "Goal": goles.append([per, mi])
        elif t == "Own Goal For":
            goles.append([per, mi])
    return dict(id=mid, liga=liga, local=h, visitante=a, gl=hs, gv=as_, tiros=tiros, goles=goles)
with open(OUT, "w") as f, ThreadPoolExecutor(8) as ex:
    for i, r in enumerate(ex.map(proc, partidos)):
        f.write(json.dumps(r, ensure_ascii=False) + "\n")
        if i % 200 == 0: print(i, flush=True)
print("hecho", flush=True)
