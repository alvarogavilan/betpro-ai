#!/usr/bin/env python3
"""Controles de calidad + tabla de cobertura de la biblioteca.
Uso: python3 -I biblioteca_datos/calidad.py   -> escribe calidad.txt y cobertura.csv junto a este script."""
import os, io, contextlib
import numpy as np, pandas as pd

B = os.path.dirname(os.path.abspath(__file__))
rd = lambda f: pd.read_parquet(os.path.join(B, f))
COB = []


def cob(dep, fuente, liga, temporadas, filas, open_, close, ht, minuto):
    COB.append(dict(deporte=dep, fuente=fuente, liga=liga, temporadas=temporadas, partidos=int(filas),
                    cuota_apertura=open_, cuota_cierre=close, descanso_periodos=ht, eventos_minuto=minuto))


def rango(s):
    s = pd.to_datetime(s, errors="coerce")
    return f"{s.min():%Y-%m-%d} .. {s.max():%Y-%m-%d}"


def overround_ok(d, cols):
    x = d[cols].dropna()
    x = x[(x > 1).all(axis=1)]
    ov = (1 / x).sum(axis=1)
    return len(x), ov.median(), ((ov < 0.98) | (ov > 1.25)).mean()


def futbol():
    d = rd("futbol/fd_europa_2005_2027.parquet")
    print("== football-data ligas principales:", len(d), "filas;", rango(d.Date))
    print("  duplicados (Div,Date,Home,Away):", d.duplicated(["Div", "Date", "HomeTeam", "AwayTeam"]).sum(),
          "| fechas nulas:", d.Date.isna().sum(), "| HT>FT:", ((d.HTHG > d.FTHG) | (d.HTAG > d.FTAG)).sum())
    for cols in (["B365H", "B365D", "B365A"], ["PSH", "PSD", "PSA"], ["PSCH", "PSCD", "PSCA"], ["B365CH", "B365CD", "B365CA"]):
        n, med, bad = overround_ok(d, cols)
        print(f"  overround {cols[0][:-1]}: n={n} mediana={med:.3f} fuera[0.98,1.25]={bad:.2%}")
    for div, g in d.groupby("Div"):
        ss = sorted(g.Season.unique())
        has = lambda c: c in g and g[c].notna().mean() > 0.5
        temps_ps = sorted(g.loc[g.PSCH.notna(), "Season"].unique()) if "PSCH" in g else []
        cob("futbol", "football-data.co.uk", div, f"{ss[0]}..{ss[-1]} ({len(ss)})", len(g),
            f"B365/PS (Pinnacle desde {temps_ps[0] if temps_ps else '-'})" if has("B365H") else "no",
            "PSC desde 2012-13; B365C/AvgC/MaxC desde 2019-20" if temps_ps else "no",
            "HT" if has("HTHG") else "no", "no (stats tiros/corners/tarjetas totales)")
    e = rd("futbol/fd_ligas_extra.parquet")
    print("== football-data ligas extra:", len(e), "filas;", rango(e.Date), "| dup:", e.duplicated(["Code", "Date", "Home", "Away"]).sum())
    n, med, bad = overround_ok(e, ["PSCH", "PSCD", "PSCA"]); print(f"  overround PSC: n={n} mediana={med:.3f} fuera={bad:.2%}")
    for c, g in e.groupby("Code"):
        ss = sorted(g.Season.astype(str).unique())
        cob("futbol", "football-data.co.uk/new", f"{c} {g.League.iloc[0]}", f"{ss[0]}..{ss[-1]} ({len(ss)})", len(g),
            "no", "PSC/AvgC/MaxC (+B365C,BFEC recientes)", "no", "no")
    s = rd("futbol/statsbomb_partidos.parquet")
    ok = ((s.goal_h + s.goal_og_h == s.home_score) & (s.goal_a + s.goal_og_a == s.away_score)).mean()
    print(f"== StatsBomb: {len(s)} partidos; goles eventos==marcador: {ok:.1%} (difiere en partidos con prorroga/penaltis)")
    for (c, g_), g in s.groupby(["competition", "gender"]):
        ss = sorted(g.season.unique())
        cob("futbol", "StatsBomb open-data", f"{c} ({g_})", ", ".join(ss) if len(ss) <= 3 else f"{ss[0]}..{ss[-1]} ({len(ss)})",
            len(g), "no", "no", "HT (eventos)", "SI: tiros+xG, a puerta, goles, corners, pases al area, faltas, tarjetas, cambios (min/seg)")
    f = rd("futbol/footballcharts_goles_minuto.parquet")
    print(f"== Football Charts: {len(f)} partidos, {f.league.nunique()} ligas; {rango(f.match_date)}; dup:",
          f.duplicated(["league", "match_date", "home_team", "away_team"]).sum(),
          "| con minutos de gol completos:", f"{(f.all_goal_times.fillna('').str.count(',') + (f.all_goal_times.notna())*1 == f.total_goals).mean():.1%}")
    for c, g in f.groupby("country"):
        ss = sorted(g.season.astype(str).unique())
        cob("futbol", "Football Charts (HF Damir81)", f"{c}: {', '.join(sorted(g.league_name.unique()))[:80]}", f"{ss[0]}..{ss[-1]}",
            len(g), "no", "no", "HT", "minutos de gol")
    o = rd("futbol/openfootball_resultados.parquet")
    print(f"== openfootball: {len(o)} partidos, {o.league.nunique()} ligas; {rango(o.date)}")
    for c, g in o.groupby("league"):
        ss = sorted(g.season.unique())
        cob("futbol", "openfootball (CC0)", f"{c} {g.league_name.iloc[0].split('|')[0].strip()}", f"{ss[0]}..{ss[-1]} ({len(ss)})",
            len(g), "no", "no", "HT parcial" if g.hthg.notna().mean() > 0.3 else "no", "no")
    i = rd("futbol/internacional_resultados.parquet"); gs = rd("futbol/internacional_goles_minuto.parquet")
    print(f"== Internacional: {len(i)} partidos {rango(i.date)}; goles con minuto: {len(gs)} ({rango(gs.date)})")
    cob("futbol", "martj42 international_results (CC0)", "Selecciones (todas)", f"{i.date.min()[:4]}..{i.date.max()[:4]}", len(i), "no", "no", "no", "minuto de cada gol (sub-muestra)")
    w = rd("futbol/wfd_resultados_historicos.parquet")
    cob("futbol", "World Football Database (CC BY)", f"{w.competition_name.nunique()} competiciones", "1888..2026", len(w), "no", "no", "HT parcial", "no")
    for fn, lg in [("futbol/minmaxxxer_premier_league_2025_26_closing_odds.parquet", "EPL"),
                   ("futbol/minmaxxxer_laliga_serie_a_bundesliga_2025_26_closing_odds.parquet", "SP1/I1/D1")]:
        cob("futbol", "minmaxxxer (HF, CC BY)", lg, "2025-26", len(rd(fn)), "no", "SI (cierre)", "no", "no")


def nba():
    q = rd("nba/nba_cuartos_1996_2025.parquet")
    qs = q[[f"h_q{i}" for i in range(1, 5)]].sum(axis=1) + q.h_ot
    print(f"== NBA cuartos: {len(q)} partidos temporadas {q.season.min()}..{q.season.max()}; suma cuartos==final: {(qs == q.home_pts).mean():.1%};"
          f" con fecha (cruce NBA-elo): {q.date.notna().mean():.1%}; dup game_id: {q.game_id.duplicated().sum()}")
    cob("baloncesto", "NBA stats PBP (HF cdechoch) + NBA-elo", "NBA", f"1996-97..2024-25 ({q.season.nunique()})", len(q), "no", "no",
        "cuartos + prorroga", "PBP crudo disponible en raw (no resumido)")
    e = rd("nba/nba_elo_partidos_1947_2025.parquet")
    cob("baloncesto", "NBA-elo (Neil Paine, MIT)", "NBA", "1946-47..2024-25", len(e), "no (prob Elo)", "no", "no", "no")
    for fn in ["nba/minmaxxxer_nba_2024_25_closing_lines_ats.parquet", "nba/minmaxxxer_nba_2025_26_closing_lines_ats.parquet", "nba/minmaxxxer_nba_2026_27_odds.parquet"]:
        cob("baloncesto", "minmaxxxer (HF, CC BY)", "NBA", fn.split("nba_")[-1][:7], len(rd(fn)), "segun fichero", "SI (cierre spread/ML/total)", "no", "no")


def nhl():
    n = rd("nhl/nhl_partidos_periodos_2013_2026.parquet")
    hs = n[["h_p1", "h_p2", "h_p3", "h_ot"]].sum(axis=1)
    reg = n.period_ending == "REG"
    print(f"== NHL: {len(n)} partidos {rango(n.game_date)}; suma periodos==final (REG): {(hs[reg] == n.home_score[reg]).mean():.1%}; dup: {n.game_id.duplicated().sum()}")
    cob("hockey", "jjerlee/nhl-analytics (HF, MIT)", "NHL", "2013-14..2026-27", len(n), "no", "no", "periodos 1-3 + OT, tiros a puerta por periodo",
        "minuto de cada gol + xG partido")
    o = rd("nhl/nhl_cuotas_jjerlee.parquet")
    cob("hockey", "jjerlee/nhl-analytics odds", "NHL", rango(o.game_date), o.game_id.nunique(), "parcial (pregame DraftKings)", "no", "no", "no")
    cob("hockey", "minmaxxxer (HF, CC BY)", "NHL", "2025-26 + 2026-27", len(rd("nhl/minmaxxxer_nhl_2025_26_closing_odds.parquet")) + len(rd("nhl/minmaxxxer_nhl_2026_27_odds.parquet")),
        "2026-27 si", "SI", "no", "no")


def tenis():
    for fn, nom in [("tenis/sackmann_atp_principal_1991_2026.parquet", "ATP cuadro principal"),
                    ("tenis/sackmann_atp_qual_challenger_2000_2026.parquet", "ATP qualys + Challenger"),
                    ("tenis/sackmann_wta_principal_1991_2026.parquet", "WTA cuadro principal"),
                    ("tenis/sackmann_wta_qual_itf_2010_2026.parquet", "WTA qualys + ITF")]:
        t = rd(fn)
        st = t.w_svpt.notna().mean()
        print(f"== {nom}: {len(t)} partidos {rango(t.tourney_date)}; con estadisticas de saque: {st:.1%}")
        cob("tenis", "Sackmann (espejo HF, CC BY-NC-SA)", nom, f"{t.tourney_date.min().year}..{t.tourney_date.max().year}", len(t), "no", "no",
            "marcador por sets", f"no (stats saque {st:.0%})")
    c = rd("tenis/cuotas_atp_wta_2025_2026.parquet")
    pr = c[["winner_open_prob", "winner_close_prob"]].dropna()
    print(f"== Cuotas tenis 2025-26: {len(c)}; prob apertura y cierre en (0,1): {pr.apply(lambda s: s.between(0, 1)).all(axis=1).mean():.1%}")
    cob("tenis", "minmaxxxer (HF, CC BY)", "ATP+WTA", "2025..2026", len(c), "SI (prob)", "SI (prob + mejor cuota)", "sets", "no")
    l = rd("tenis/livetennis_partidos_2023_2026.parquet")
    cob("tenis", "Live Tennis API muestra (CC BY-NC)", "ATP/WTA/Chall/ITF (indice)", "2023..2026", len(l), "no", "no", "no", "pbp solo oct-2026 (no incluido)")
    s = rd("tenis/sackmann_slam_pbp_indice_partidos.parquet")
    cob("tenis", "Sackmann slam_pointbypoint", "Grand Slams (indice; puntos en raw)", "2011..2024", len(s), "no", "no", "no", "punto a punto (raw)")


def multi():
    m = rd("multi/cierre_vs_resultado_14_ligas.parquet")
    p = m.home_no_vig_close_prob
    print(f"== Cierre vs resultado 14 ligas: {len(m)}; prob no-vig en (0,1): {p.between(0, 1).mean():.1%}")
    for f, g in m.groupby("fichero"):
        cob("multi", "edushinka (HF, CC BY)", f.replace("_closing_prices_vs_results.csv", ""), "ver nombre", len(g), "no", "SI (prob no-vig media)", "no", "no")
    cob("beisbol", "minmaxxxer (HF, CC BY)", "MLB", "2025", len(rd("mlb/minmaxxxer_mlb_2025_closing_odds.parquet")), "no", "SI", "no", "no")


if __name__ == "__main__":
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        for fn in (futbol, nba, nhl, tenis, multi):
            fn()
    txt = buf.getvalue(); print(txt)
    open(os.path.join(B, "calidad.txt"), "w").write(txt)
    pd.DataFrame(COB).to_csv(os.path.join(B, "cobertura.csv"), index=False)
    print("cobertura.csv:", len(COB), "filas")
