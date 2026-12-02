#!/usr/bin/env python3
"""Descarga idempotente de la biblioteca de datos historicos (fuentes gratuitas y legales).

Uso:
  python3 -I biblioteca_datos/descargar.py [seccion ...] [--raw DIR] [--force]
Secciones: fd fd_new statsbomb tenis_charting hf build  (sin argumentos = todas)

- Los ficheros brutos (grandes) van a --raw (por defecto $BIBLIO_RAW o ./biblioteca_raw).
- Los resumenes compactos (parquet) se escriben en la carpeta de este script.
- Idempotente: un fichero bruto ya descargado no se vuelve a pedir salvo --force
  (las temporadas en curso y los ficheros new/ se refrescan siempre si tienen >1 dia).
"""
import os, sys, json, time, gzip, io, re, argparse, urllib.request, concurrent.futures as cf

AQUI = os.path.dirname(os.path.abspath(__file__))
UA = {"User-Agent": "Mozilla/5.0 (research data library; non-commercial)"}

FD_LIGAS = ["E0","E1","E2","E3","EC","SC0","SC1","SC2","SC3","D1","D2","I1","I2",
            "SP1","SP2","F1","F2","N1","B1","P1","T1","G1"]
FD_NEW = ["ARG","AUT","BRA","CHN","DNK","FIN","IRL","JPN","MEX","NOR","POL","ROU","RUS","SWE","SWZ","USA"]
FD_TEMPS = [f"{y%100:02d}{(y+1)%100:02d}" for y in range(2005, 2027)]  # 0506 .. 2627
TEMP_EN_CURSO = {"2526", "2627"}


def get(url, dest, force=False, max_age_days=None, tries=4):
    """Descarga url -> dest. Devuelve True si existe al final."""
    if os.path.exists(dest) and os.path.getsize(dest) > 0 and not force:
        if max_age_days is None or (time.time() - os.path.getmtime(dest)) < max_age_days * 86400:
            return True
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
            tmp = dest + ".part"
            with open(tmp, "wb") as f:
                f.write(data)
            os.replace(tmp, dest)
            return True
        except urllib.error.HTTPError as e:
            if e.code in (403, 404, 410):
                return False
            time.sleep(2 * (i + 1))
        except Exception:
            time.sleep(2 * (i + 1))
    return False


# ---------------------------------------------------------------- football-data
def sec_fd(raw, force):
    base = "https://football-data.co.uk/mmz4281"
    tareas = []
    for t in FD_TEMPS:
        for d in FD_LIGAS:
            tareas.append((f"{base}/{t}/{d}.csv", f"{raw}/fd/{d}_{t}.csv",
                           1 if t in TEMP_EN_CURSO else None))
    ok = 0
    with cf.ThreadPoolExecutor(6) as ex:
        for r in ex.map(lambda a: get(a[0], a[1], force, a[2]), tareas):
            ok += r
    print(f"[fd] {ok}/{len(tareas)} ficheros presentes")


def sec_fd_new(raw, force):
    base = "https://football-data.co.uk/new"
    ok = sum(get(f"{base}/{c}.csv", f"{raw}/fd_new/{c}.csv", force, 1) for c in FD_NEW)
    print(f"[fd_new] {ok}/{len(FD_NEW)} ficheros presentes")


# ---------------------------------------------------------------- Hugging Face
# (repo, regex de rutas a bajar). Todas con licencia abierta declarada en su ficha.
HF_SETS = [
    ("Aneeshers/tennis-sackmann-archive",            # CC BY-NC-SA 4.0 (espejo de JeffSackmann)
     r"^(atp/atp_matches_(19[89]\d|20\d\d)\.csv|atp/atp_matches_qual_chall_20\d\d\.csv|"
     r"wta/wta_matches_(19[89]\d|20\d\d)\.csv|wta/wta_matches_qual_itf_20\d\d\.csv|"
     r"(atp|wta)/(atp|wta)_players\.csv|.*matches_data_dictionary\.txt|slam_pointbypoint/\d{4}-[a-z]+-matches\.csv|LICENSE)$"),
    ("minmaxxxer/atp-wta-matches-with-odds", r".*\.parquet$|README\.md"),     # CC BY 4.0
    ("livetennisapi/tennis-point-by-point", r"^(matches|players)\.csv\.gz$|README\.md|DATA_DICTIONARY\.md"),  # CC BY-NC 4.0
    ("jjerlee/nhl-analytics", r"^data/(games|odds|playbyplay|team_box)\.parquet$|README\.md"),          # MIT
    ("cdechoch/nba-data-archive", r"^per_season/nbastats/(po_)?\d{4}\.parquet$|README\.md"),            # Apache-2.0
    ("edushinka/closing-odds-vs-results-14-leagues", r".*\.csv$|README\.md"),  # CC BY 4.0
    ("Damir81/football-charts-results-goal-timing", r".*\.csv$|README\.md"),   # CC BY 4.0
    ("mattcrawford/world-football-match-results", r".*\.zip$|README\.md"),     # CC BY 4.0
]


def hf_list(repo):
    url = f"https://huggingface.co/api/datasets/{repo}/tree/main?recursive=true"
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return [x["path"] for x in json.load(r) if x["type"] == "file"]


def sec_hf(raw, force):
    for repo, rx in HF_SETS:
        try:
            paths = [p for p in hf_list(repo) if re.search(rx, p)]
        except Exception as e:
            print(f"[hf] {repo}: no accesible ({e})"); continue
        tareas = [(f"https://huggingface.co/datasets/{repo}/resolve/main/{p}",
                   f"{raw}/hf/{repo.replace('/', '__')}/{p}") for p in paths]
        with cf.ThreadPoolExecutor(4) as ex:
            ok = sum(ex.map(lambda a: get(a[0], a[1], force), tareas))
        print(f"[hf] {repo}: {ok}/{len(tareas)}")


# ---------------------------------------------------------------- StatsBomb open data
SB = "https://raw.githubusercontent.com/statsbomb/open-data/master/data"


def _sb_resumen(mid, home):
    """Descarga eventos de un partido y devuelve lista compacta de eventos relevantes.
    Cada evento: [periodo, minuto, segundo, equipo(0 local/1 visit), tipo, xg]"""
    req = urllib.request.Request(f"{SB}/events/{mid}.json", headers=UA)
    with urllib.request.urlopen(req, timeout=180) as r:
        ev = json.load(r)
    out = []
    for e in ev:
        p = e.get("period")
        if p is None or p > 4:            # 5 = tanda de penaltis
            continue
        t = 0 if e.get("team", {}).get("name") == home else 1
        m, s, ty = e.get("minute", 0), e.get("second", 0), e["type"]["name"]
        if ty == "Shot":
            sh = e["shot"]; o = sh["outcome"]["name"]; xg = round(sh.get("statsbomb_xg", 0) or 0, 4)
            pen = sh.get("type", {}).get("name") == "Penalty"
            out.append([p, m, s, t, "shot_pen" if pen else "shot", xg])
            if o in ("Goal", "Saved", "Saved To Post"):
                out.append([p, m, s, t, "sot", xg])
            if o == "Goal":
                out.append([p, m, s, t, "goal", xg])
        elif ty == "Own Goal For":
            out.append([p, m, s, t, "goal_og", 0])
        elif ty == "Pass":
            pa = e.get("pass", {})
            if pa.get("type", {}).get("name") == "Corner":
                out.append([p, m, s, t, "corner", 0])
            elif pa.get("outcome") is None:
                loc = pa.get("end_location") or [0, 0]
                if loc[0] >= 102 and 18 <= loc[1] <= 62:
                    out.append([p, m, s, t, "box_pass", 0])
        elif ty in ("Foul Committed", "Bad Behaviour"):
            card = (e.get("foul_committed") or e.get("bad_behaviour") or {}).get("card", {}).get("name")
            if ty == "Foul Committed":
                out.append([p, m, s, t, "foul", 0])
            if card == "Yellow Card": out.append([p, m, s, t, "yellow", 0])
            elif card in ("Red Card", "Second Yellow"): out.append([p, m, s, t, "red", 0])
        elif ty == "Substitution":
            out.append([p, m, s, t, "sub", 0])
        elif ty == "Half End" and t == 0:
            out.append([p, m, s, t, "period_end", 0])
    return out


def sec_statsbomb(raw, force):
    d = f"{raw}/statsbomb"
    if not get(f"{SB}/competitions.json", f"{d}/competitions.json", force, 7):
        print("[statsbomb] no accesible"); return
    comps = json.load(open(f"{d}/competitions.json"))
    partidos = []
    for c in comps:
        f = f"{d}/matches/{c['competition_id']}_{c['season_id']}.json"
        if get(f"{SB}/matches/{c['competition_id']}/{c['season_id']}.json", f, force):
            for m in json.load(open(f)):
                partidos.append((m["match_id"], m["home_team"]["home_team_name"]))
    os.makedirs(f"{d}/resumen", exist_ok=True)

    def uno(a):
        mid, home = a
        dest = f"{d}/resumen/{mid}.json"
        if os.path.exists(dest) and not force:
            return True
        for i in range(3):
            try:
                r = _sb_resumen(mid, home)
                json.dump(r, open(dest + ".part", "w"), separators=(",", ":")); os.replace(dest + ".part", dest)
                return True
            except Exception:
                time.sleep(3 * (i + 1))
        return False
    with cf.ThreadPoolExecutor(8) as ex:
        ok = sum(ex.map(uno, partidos))
    print(f"[statsbomb] {ok}/{len(partidos)} partidos resumidos")
