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
    # Cuotas recientes (CC BY 4.0) de minmaxxxer: NBA/NHL/MLB/NFL y ligas top de futbol
    ("minmaxxxer/nba-closing-lines-ats-2024-25", r".*\.parquet$"),
    ("minmaxxxer/nba-closing-lines-ats-2025-26", r".*\.parquet$"),
    ("minmaxxxer/nba-odds-2026-27", r".*\.(parquet|csv)$"),
    ("minmaxxxer/nhl-closing-odds-2025-26", r".*\.parquet$"),
    ("minmaxxxer/nhl-odds-2026-27", r".*\.(parquet|csv)$"),
    ("minmaxxxer/mlb-closing-odds-2025", r".*\.parquet$"),
    ("minmaxxxer/pinnacle-closing-lines-nba-nhl", r".*\.parquet$"),
    ("minmaxxxer/premier-league-closing-odds-2025-26", r".*\.parquet$"),
    ("minmaxxxer/laliga-serie-a-bundesliga-closing-odds-2025-26", r".*\.parquet$"),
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


# ---------------------------------------------------------------- repos GitHub (CC0)
GIT_REPOS = ["openfootball/football.json", "martj42/international_results", "Neil-Paine-1/NBA-elo"]


def sec_git(raw, force):
    import subprocess
    for r in GIT_REPOS:
        dest = f"{raw}/git/{r.split('/')[1]}"
        if os.path.isdir(f"{dest}/.git"):
            cmd = ["git", "-C", dest, "pull", "-q", "--ff-only"]
        else:
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            cmd = ["git", "clone", "-q", "--depth", "1", f"https://github.com/{r}", dest]
        rc = subprocess.run(cmd, env={**os.environ, "GIT_TERMINAL_PROMPT": "0"}).returncode
        print(f"[git] {r}: {'ok' if rc == 0 else 'ERROR'}")


# ================================================================ BUILD (resumenes compactos)
def _pd():
    import pandas as pd
    return pd


def _save(df, rel):
    dest = os.path.join(AQUI, rel)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    df.to_parquet(dest, index=False, compression="zstd")
    print(f"  -> {rel}: {len(df):,} filas, {os.path.getsize(dest)/1e6:.1f} MB")
    return df


def _read_fd(f):
    pd = _pd()
    for enc in ("utf-8-sig", "latin-1"):
        try:
            d = pd.read_csv(f, encoding=enc, on_bad_lines="skip", low_memory=False)
            break
        except UnicodeDecodeError:
            continue
    d.columns = [c.replace("﻿", "").replace("ï»¿", "").strip() for c in d.columns]
    d = d.loc[:, [c for c in d.columns if c and not c.startswith("Unnamed")]]
    return d.dropna(subset=["HomeTeam", "AwayTeam"]) if "HomeTeam" in d else d.dropna(how="all")


def build_fd(raw):
    pd = _pd(); import glob
    partes = []
    for f in sorted(glob.glob(f"{raw}/fd/*.csv")):
        div, t = os.path.basename(f)[:-4].rsplit("_", 1)
        d = _read_fd(f)
        if d.empty: continue
        d = d.assign(Div=div, Season=f"20{t[:2]}-20{t[2:]}").copy()
        partes.append(d)
    df = pd.concat(partes, ignore_index=True)
    df["Date"] = pd.to_datetime(df["Date"], dayfirst=True, errors="coerce", format="mixed")
    txt = {"Div", "Season", "Date", "Time", "HomeTeam", "AwayTeam", "FTR", "HTR", "Referee"}
    for c in df.columns:
        if c not in txt:
            df[c] = pd.to_numeric(df[c], errors="coerce").astype("float32")
    # quitar columnas casi vacias (<200 valores)
    df = df.loc[:, [c for c in df.columns if c in txt or df[c].notna().sum() >= 200]]
    df = df.drop_duplicates(subset=["Div", "Date", "HomeTeam", "AwayTeam"])
    first = ["Div", "Season", "Date", "Time", "HomeTeam", "AwayTeam", "FTHG", "FTAG", "FTR", "HTHG", "HTAG", "HTR"]
    df = df[first + [c for c in df.columns if c not in first]].sort_values(["Div", "Date"])
    _save(df, "futbol/fd_europa_2005_2027.parquet")


def build_fd_new(raw):
    pd = _pd(); import glob
    partes = []
    for f in sorted(glob.glob(f"{raw}/fd_new/*.csv")):
        d = pd.read_csv(f, encoding="utf-8-sig", low_memory=False)
        d = d.loc[:, [c for c in d.columns if c and not str(c).startswith("Unnamed")]]
        d["Code"] = os.path.basename(f)[:-4]
        partes.append(d.dropna(subset=["Home", "Away"]))
    df = pd.concat(partes, ignore_index=True)
    df["Date"] = pd.to_datetime(df["Date"], dayfirst=True, errors="coerce", format="mixed")
    for c in ["League", "Season", "Home", "Away"]:
        df[c] = df[c].astype(str).str.strip()
    for c in df.columns:
        if c not in {"Country", "League", "Season", "Date", "Time", "Home", "Away", "Res", "Code"}:
            df[c] = pd.to_numeric(df[c], errors="coerce").astype("float32")
    df = df.drop_duplicates(subset=["Code", "Date", "Home", "Away"])
    _save(df, "futbol/fd_ligas_extra.parquet")


def build_statsbomb(raw):
    pd = _pd(); import glob
    d = f"{raw}/statsbomb"
    comps = {(c["competition_id"], c["season_id"]): c for c in json.load(open(f"{d}/competitions.json"))}
    filas, evs = [], []
    for f in sorted(glob.glob(f"{d}/matches/*.json")):
        cid, sid = map(int, os.path.basename(f)[:-5].split("_"))
        c = comps.get((cid, sid), {})
        for m in json.load(open(f)):
            mid = m["match_id"]; rf = f"{d}/resumen/{mid}.json"
            if not os.path.exists(rf): continue
            ev = json.load(open(rf))
            filas.append(dict(match_id=mid, competition=c.get("competition_name"), country=c.get("country_name"),
                              gender=c.get("competition_gender"), season=c.get("season_name"),
                              date=m.get("match_date"), kick_off=m.get("kick_off"),
                              home=m["home_team"]["home_team_name"], away=m["away_team"]["away_team_name"],
                              home_score=m.get("home_score"), away_score=m.get("away_score"),
                              stage=(m.get("competition_stage") or {}).get("name")))
            for e in ev:
                evs.append([mid] + e)
    P = pd.DataFrame(filas)
    E = pd.DataFrame(evs, columns=["match_id", "period", "minute", "second", "team", "type", "xg"])
    E["type"] = E["type"].astype("category")
    for c in ["period", "minute", "second", "team"]:
        E[c] = E[c].astype("int16")
    E["xg"] = E["xg"].astype("float32")
    # agregados por partido
    g = E[E.type.isin(["shot", "shot_pen", "sot", "goal", "goal_og", "corner", "yellow", "red", "box_pass"])]
    agg = g.pivot_table(index="match_id", columns=["type", "team"], values="minute", aggfunc="count", fill_value=0, observed=True)
    agg.columns = [f"{t}_{'h' if s == 0 else 'a'}" for t, s in agg.columns]
    xg = E[E.type.isin(["shot", "shot_pen"])].pivot_table(index="match_id", columns="team", values="xg", aggfunc="sum", fill_value=0)
    xg.columns = ["xg_h" if c == 0 else "xg_a" for c in xg.columns]
    ht = E[E.type.isin(["goal", "goal_og"]) & (E.period == 1)].pivot_table(index="match_id", columns="team", values="minute", aggfunc="count", fill_value=0)
    ht.columns = ["ht_h" if c == 0 else "ht_a" for c in ht.columns]
    P = P.set_index("match_id").join(agg).join(xg.round(3)).join(ht).reset_index()
    for c in ["ht_h", "ht_a"]:
        P[c] = P[c].fillna(0).astype(int)
    P = P.drop_duplicates("match_id").sort_values(["competition", "season", "date"])
    _save(P, "futbol/statsbomb_partidos.parquet")
    _save(E, "futbol/statsbomb_eventos_minuto.parquet")


def build_otros_futbol(raw):
    pd = _pd(); import glob, zipfile
    # Football Charts (Damir81) - minutos de gol, 98 ligas
    f = glob.glob(f"{raw}/hf/Damir81__football-charts-results-goal-timing/*.csv")
    if f:
        d = pd.read_csv(f[0], low_memory=False)
        d = d.drop_duplicates(subset=["league", "match_date", "home_team", "away_team"])
        _save(d, "futbol/footballcharts_goles_minuto.parquet")
    # openfootball (CC0)
    filas = []
    for f in glob.glob(f"{raw}/git/football.json/*/*.json"):
        temp, liga = f.split("/")[-2], os.path.basename(f)[:-5]
        try: j = json.load(open(f))
        except Exception: continue
        for m in j.get("matches", []):
            sc = m.get("score") or {}
            if isinstance(sc, list):
                sc = {"ft": sc}
            ft, ht = sc.get("ft"), sc.get("ht")
            if m.get("score1") is not None and not ft:
                ft = [m.get("score1"), m.get("score2")]
            if not ft: continue
            filas.append(dict(league=liga, league_name=j.get("name"), season=temp, date=m.get("date"), time=m.get("time"),
                              round=m.get("round"), home=m.get("team1"), away=m.get("team2"),
                              fthg=ft[0], ftag=ft[1], hthg=ht[0] if ht else None, htag=ht[1] if ht else None))
    if filas:
        d = pd.DataFrame(filas)
        d = d[~d.league.str.endswith("-full")].drop_duplicates(subset=["league", "date", "home", "away"])
        _save(d, "futbol/openfootball_resultados.parquet")
    # Resultados internacionales (martj42, CC0) + goleadores con minuto
    b = f"{raw}/git/international_results"
    if os.path.exists(f"{b}/results.csv"):
        _save(pd.read_csv(f"{b}/results.csv"), "futbol/internacional_resultados.parquet")
        _save(pd.read_csv(f"{b}/goalscorers.csv"), "futbol/internacional_goles_minuto.parquet")
        _save(pd.read_csv(f"{b}/shootouts.csv"), "futbol/internacional_penaltis.parquet")
    # World Football Database (CC BY 4.0)
    z = glob.glob(f"{raw}/hf/mattcrawford__world-football-match-results/*.zip")
    if z:
        with zipfile.ZipFile(z[0]) as zz:
            n = [x for x in zz.namelist() if x.endswith("matches.csv")][0]
            d = pd.read_csv(zz.open(n), low_memory=False)
        _save(d.drop(columns=[c for c in ["upstream_source_url"] if c in d]), "futbol/wfd_resultados_historicos.parquet")
    # minmaxxxer: cuotas de cierre ligas top 2025-26
    for rep in ["premier-league-closing-odds-2025-26", "laliga-serie-a-bundesliga-closing-odds-2025-26"]:
        for f in glob.glob(f"{raw}/hf/minmaxxxer__{rep}/*.parquet"):
            _save(pd.read_parquet(f), f"futbol/minmaxxxer_{os.path.basename(f)}")


def build_tenis(raw):
    pd = _pd(); import glob
    b = f"{raw}/hf/Aneeshers__tennis-sackmann-archive"
    def junta(pat, desde):
        fs = [f for f in sorted(glob.glob(pat)) if int(re.findall(r"(\d{4})\.csv$", f)[0]) >= desde]
        d = pd.concat([pd.read_csv(f, low_memory=False) for f in fs], ignore_index=True)
        d["tourney_date"] = pd.to_datetime(d["tourney_date"].astype("Int64").astype(str), format="%Y%m%d", errors="coerce")
        for c in d.columns:
            if d[c].dtype == "float64": d[c] = d[c].astype("float32")
            elif d[c].dtype == object or str(d[c].dtype) == "str": d[c] = d[c].astype("string")
        return d.drop_duplicates(subset=["tourney_id", "match_num", "winner_id", "loser_id"])
    _save(junta(f"{b}/atp/atp_matches_[0-9][0-9][0-9][0-9].csv", 1991), "tenis/sackmann_atp_principal_1991_2026.parquet")
    _save(junta(f"{b}/atp/atp_matches_qual_chall_*.csv", 2000), "tenis/sackmann_atp_qual_challenger_2000_2026.parquet")
    _save(junta(f"{b}/wta/wta_matches_[0-9][0-9][0-9][0-9].csv", 1991), "tenis/sackmann_wta_principal_1991_2026.parquet")
    _save(junta(f"{b}/wta/wta_matches_qual_itf_*.csv", 2010), "tenis/sackmann_wta_qual_itf_2010_2026.parquet")
    pl = pd.concat([pd.read_csv(f"{b}/{t}/{t}_players.csv", low_memory=False).assign(tour=t.upper()) for t in ("atp", "wta")])
    _save(pl, "tenis/sackmann_jugadores.parquet")
    sl = [pd.read_csv(f, low_memory=False).assign(fichero=os.path.basename(f)) for f in sorted(glob.glob(f"{b}/slam_pointbypoint/*-matches.csv"))]
    if sl: _save(pd.concat(sl, ignore_index=True).astype(str), "tenis/sackmann_slam_pbp_indice_partidos.parquet")
    # cuotas 2025-26 (minmaxxxer, CC BY 4.0)
    fs = sorted(glob.glob(f"{raw}/hf/minmaxxxer__atp-wta-matches-with-odds/*.parquet"))
    if fs:
        d = pd.concat([pd.read_parquet(f).assign(fichero=os.path.basename(f)) for f in fs], ignore_index=True)
        _save(d, "tenis/cuotas_atp_wta_2025_2026.parquet")
    # Live Tennis API (CC BY-NC 4.0): indice de 214k partidos 2023-2026 (ATP/WTA/Challenger/ITF)
    f = f"{raw}/hf/livetennisapi__tennis-point-by-point/matches.csv.gz"
    if os.path.exists(f):
        _save(pd.read_csv(f, low_memory=False), "tenis/livetennis_partidos_2023_2026.parquet")


NBA_ALIAS = {"BRK": "BKN", "CHO": "CHA", "CHH": "CHA", "PHO": "PHX", "NOK": "NOP", "NOH": "NOP", "NJN": "BKN",
             "SEA": "OKC", "VAN": "MEM", "WSB": "WAS", "GS": "GSW", "NO": "NOP", "NY": "NYK", "SA": "SAS", "UTAH": "UTA"}


def build_nba(raw):
    pd = _pd(); import glob
    filas = []
    for f in sorted(glob.glob(f"{raw}/hf/cdechoch__nba-data-archive/per_season/nbastats/*.parquet")):
        d = pd.read_parquet(f, columns=["GAME_ID", "EVENTNUM", "PERIOD", "SCORE", "HOMEDESCRIPTION", "VISITORDESCRIPTION",
                                        "PLAYER1_TEAM_ABBREVIATION", "_season", "_season_type"])
        d = d.sort_values(["GAME_ID", "PERIOD", "EVENTNUM"])
        sc = d.dropna(subset=["SCORE"]).copy()
        ab = sc.SCORE.str.extract(r"(\d+)\s*-\s*(\d+)").astype(float)
        sc["away"], sc["home"] = ab[0], ab[1]
        last = sc.groupby(["GAME_ID", "PERIOD"])[["home", "away"]].max()
        hteam = d[d.HOMEDESCRIPTION.notna()].groupby("GAME_ID").PLAYER1_TEAM_ABBREVIATION.agg(lambda s: s.mode().iat[0] if s.notna().any() else None)
        ateam = d[d.VISITORDESCRIPTION.notna()].groupby("GAME_ID").PLAYER1_TEAM_ABBREVIATION.agg(lambda s: s.mode().iat[0] if s.notna().any() else None)
        meta = d.groupby("GAME_ID")[["_season", "_season_type"]].first()
        for gid, g in last.groupby(level=0):
            g = g.droplevel(0).sort_index().cummax()
            h, a = g.home.diff().fillna(g.home), g.away.diff().fillna(g.away)
            r = dict(game_id=int(gid), season=int(meta.loc[gid, "_season"]), season_type=meta.loc[gid, "_season_type"],
                     home=hteam.get(gid), away=ateam.get(gid), home_pts=g.home.iloc[-1], away_pts=g.away.iloc[-1],
                     n_periods=int(g.index.max()))
            for p in range(1, 5):
                r[f"h_q{p}"] = h.get(p); r[f"a_q{p}"] = a.get(p)
            r["h_ot"] = h[h.index > 4].sum() if g.index.max() > 4 else 0
            r["a_ot"] = a[a.index > 4].sum() if g.index.max() > 4 else 0
            filas.append(r)
    Q = pd.DataFrame(filas)
    # fechas desde NBA-elo (MIT): cruce por temporada + equipos + marcador final
    fe = f"{raw}/git/NBA-elo/nba_elo.csv"
    if os.path.exists(fe):
        e = pd.read_csv(fe); e2 = f"{raw}/git/NBA-elo/NBA Elo 2025 - nba_elo.csv"
        if os.path.exists(e2): e = pd.concat([e, pd.read_csv(e2)]).drop_duplicates(subset=["date", "team1", "team2"])
        e = e[e.is_home == 1].copy()
        e["home"], e["away"] = e.team1.replace(NBA_ALIAS), e.team2.replace(NBA_ALIAS)
        e["season"] = e.season - 1
        e = e.rename(columns={"score1": "home_pts", "score2": "away_pts"})
        Q["home_n"], Q["away_n"] = Q.home.replace(NBA_ALIAS), Q.away.replace(NBA_ALIAS)
        m = Q.merge(e[["season", "home", "away", "home_pts", "away_pts", "date", "elo1_pre", "elo2_pre", "elo_prob1"]]
                    .rename(columns={"home": "home_n", "away": "away_n"}),
                    on=["season", "home_n", "away_n", "home_pts", "away_pts"], how="left")
        Q = m.drop_duplicates("game_id").drop(columns=["home_n", "away_n"])
        _save(e.drop(columns=["is_home"]), "nba/nba_elo_partidos_1947_2025.parquet")
    _save(Q.sort_values("game_id"), "nba/nba_cuartos_1996_2025.parquet")
    for rep in ["nba-closing-lines-ats-2024-25", "nba-closing-lines-ats-2025-26", "nba-odds-2026-27",
                "pinnacle-closing-lines-nba-nhl", "mlb-closing-odds-2025"]:
        for f in glob.glob(f"{raw}/hf/minmaxxxer__{rep}/*.parquet"):
            dep = "multi" if "pinnacle" in rep else rep.split("-")[0]
            _save(pd.read_parquet(f), f"{dep}/minmaxxxer_{os.path.basename(f)}")


def build_nhl(raw):
    pd = _pd(); import glob
    b = f"{raw}/hf/jjerlee__nhl-analytics/data"
    if not os.path.exists(f"{b}/games.parquet"): return
    G = pd.read_parquet(f"{b}/games.parquet")
    P = pd.read_parquet(f"{b}/playbyplay.parquet", columns=["game_id", "period", "period_type", "event_type", "owner_team", "time_in_period"])
    gl = P[P.event_type == "goal"].merge(G[["game_id", "home_team", "away_team"]], on="game_id")
    gl["lado"] = (gl.owner_team == gl.away_team).map({True: "a", False: "h"})
    t = gl.time_in_period.str.split(":", expand=True).astype(float)
    gl["min_partido"] = ((gl.period - 1) * 20 + t[0] + t[1] / 60).round(2)
    reg = gl[gl.period_type != "SO"]
    per = reg.assign(p=reg.period.clip(upper=4)).pivot_table(index="game_id", columns=["lado", "p"], values="period", aggfunc="count", fill_value=0)
    per.columns = [f"{l}_p{p}" if p < 4 else f"{l}_ot" for l, p in per.columns]
    sog = P[P.event_type.isin(["shot-on-goal", "goal"]) & (P.period_type == "REG")].merge(G[["game_id", "away_team"]], on="game_id")
    sog["lado"] = (sog.owner_team == sog.away_team).map({True: "a", False: "h"})
    sp = sog.pivot_table(index="game_id", columns=["lado", "period"], values="event_type", aggfunc="count", fill_value=0)
    sp.columns = [f"sog_{l}_p{p}" for l, p in sp.columns]
    mins = reg.sort_values("min_partido").groupby("game_id").apply(
        lambda g: ";".join(f"{l}{m}" for l, m in zip(g.lado, g.min_partido)), include_groups=False).rename("goles_min")
    out = G.set_index("game_id").join(per).join(sp).join(mins).reset_index()
    _save(out, "nhl/nhl_partidos_periodos_2013_2026.parquet")
    _save(pd.read_parquet(f"{b}/odds.parquet"), "nhl/nhl_cuotas_jjerlee.parquet")
    for rep in ["nhl-closing-odds-2025-26", "nhl-odds-2026-27"]:
        for f in glob.glob(f"{raw}/hf/minmaxxxer__{rep}/*.parquet"):
            _save(pd.read_parquet(f), f"nhl/minmaxxxer_{os.path.basename(f)}")


def build_multi(raw):
    pd = _pd(); import glob
    fs = sorted(glob.glob(f"{raw}/hf/edushinka__closing-odds-vs-results-14-leagues/*.csv"))
    if fs:
        d = pd.concat([pd.read_csv(f, low_memory=False).assign(fichero=os.path.basename(f)) for f in fs], ignore_index=True)
        _save(d.astype({c: str for c in d.columns if d[c].dtype == object}), "multi/cierre_vs_resultado_14_ligas.parquet")


BUILDS = {"fd": build_fd, "fd_new": build_fd_new, "statsbomb": build_statsbomb, "futbol_otros": build_otros_futbol,
          "tenis": build_tenis, "nba": build_nba, "nhl": build_nhl, "multi": build_multi}
SECS = {"fd": sec_fd, "fd_new": sec_fd_new, "hf": sec_hf, "git": sec_git, "statsbomb": sec_statsbomb}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("secciones", nargs="*", help=f"descargas: {list(SECS)}; build: build o build:<{','.join(BUILDS)}>")
    ap.add_argument("--raw", default=os.environ.get("BIBLIO_RAW", os.path.abspath("biblioteca_raw")))
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()
    secs = a.secciones or list(SECS) + ["build"]
    os.makedirs(a.raw, exist_ok=True)
    for s in secs:
        if s in SECS:
            SECS[s](a.raw, a.force)
        elif s == "build" or s.startswith("build:"):
            for k in ([s.split(":", 1)[1]] if ":" in s else BUILDS):
                print(f"[build] {k}")
                BUILDS[k](a.raw)
        else:
            print("seccion desconocida:", s)


if __name__ == "__main__":
    main()
