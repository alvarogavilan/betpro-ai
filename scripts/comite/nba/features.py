"""Features pre-partido NBA (solo con partidos ANTERIORES a la fecha del partido).
Salida: features.parquet con una fila por partido (3 temporadas: 2024-25, 2025-26, 2026-27 oct-nov)."""
import numpy as np, pandas as pd, math, os
HF = "/tmp/claude-0/hf"
OUT = os.path.dirname(os.path.abspath(__file__))
FILES = ["nba-closing-lines-ats-2024-25/nba_2024_25_closing_lines_ats.csv",
         "nba-closing-lines-ats-2025-26/nba_2025_26_closing_lines_ats.csv",
         "nba-odds-2026-27/nba_2026_27_odds.csv"]
# coordenadas aproximadas del pabellón y huso (UTC offset estándar)
GEO = {"Atlanta Hawks":(33.76,-84.40,-5),"Boston Celtics":(42.37,-71.06,-5),"Brooklyn Nets":(40.68,-73.97,-5),
"Charlotte Hornets":(35.23,-80.84,-5),"Chicago Bulls":(41.88,-87.67,-6),"Cleveland Cavaliers":(41.50,-81.69,-5),
"Dallas Mavericks":(32.79,-96.81,-6),"Denver Nuggets":(39.75,-105.01,-7),"Detroit Pistons":(42.34,-83.06,-5),
"Golden State Warriors":(37.77,-122.39,-8),"Houston Rockets":(29.75,-95.36,-6),"Indiana Pacers":(39.76,-86.16,-5),
"Los Angeles Clippers":(33.94,-118.34,-8),"Los Angeles Lakers":(34.04,-118.27,-8),"Memphis Grizzlies":(35.14,-90.05,-6),
"Miami Heat":(25.78,-80.19,-5),"Milwaukee Bucks":(43.04,-87.92,-6),"Minnesota Timberwolves":(44.98,-93.28,-6),
"New Orleans Pelicans":(29.95,-90.08,-6),"New York Knicks":(40.75,-73.99,-5),"Oklahoma City Thunder":(35.46,-97.52,-6),
"Orlando Magic":(28.54,-81.38,-5),"Philadelphia 76ers":(39.90,-75.17,-5),"Phoenix Suns":(33.45,-112.07,-7),
"Portland Trail Blazers":(45.53,-122.67,-8),"Sacramento Kings":(38.58,-121.50,-8),"San Antonio Spurs":(29.43,-98.44,-6),
"Toronto Raptors":(43.64,-79.38,-5),"Utah Jazz":(40.77,-111.90,-7),"Washington Wizards":(38.90,-77.02,-5)}
def km(a, b):
    (la1, lo1, _), (la2, lo2, _) = GEO[a], GEO[b]
    p = math.pi/180; h = math.sin((la2-la1)*p/2)**2 + math.cos(la1*p)*math.cos(la2*p)*math.sin((lo2-lo1)*p/2)**2
    return 12742*math.asin(math.sqrt(h))

def load():
    d = pd.concat([pd.read_csv(f"{HF}/{f}") for f in FILES], ignore_index=True)
    d = d[d.home_team.isin(GEO) & d.away_team.isin(GEO)].copy()
    d["t"] = pd.to_datetime(d.start_time_utc); d["date"] = pd.to_datetime(d.date_et)
    d = d.sort_values("t").reset_index(drop=True)
    d["margin"] = d.home_score - d.away_score; d["pts"] = d.home_score + d.away_score
    d["mv_spread"] = d.close_spread_home - d.open_spread_home   # <0: el local se hace más favorito
    d["mv_total"] = d.close_total - d.open_total
    d["atsm_open"] = d.margin + d.open_spread_home               # >0 local cubre línea de apertura
    d["totm_open"] = d.pts - d.open_total
    return d

def ridge_ratings(past, w, target, lam=3.0, teams=None):
    """y = c + r_home - r_away (spread-like) ponderado; devuelve dict rating, c."""
    idx = {t: i for i, t in enumerate(teams)}; n = len(past); k = len(teams)
    X = np.zeros((n, k+1)); X[:, k] = 1
    X[np.arange(n), past.home_team.map(idx).values] = 1; X[np.arange(n), past.away_team.map(idx).values] = -1
    W = w; A = X.T @ (X*W[:, None]); A[:k, :k] += lam*np.eye(k); b = X.T @ (W*target)
    s = np.linalg.solve(A, b); return dict(zip(teams, s[:k])), s[k]

def sum_ratings(past, w, target, lam=3.0, teams=None):
    """y = c + p_home + p_away (para totales / ritmo)."""
    idx = {t: i for i, t in enumerate(teams)}; n = len(past); k = len(teams)
    X = np.zeros((n, k+1)); X[:, k] = 1
    X[np.arange(n), past.home_team.map(idx).values] += 1; X[np.arange(n), past.away_team.map(idx).values] += 1
    A = X.T @ (X*w[:, None]); A[:k, :k] += lam*np.eye(k); b = X.T @ (w*target)
    s = np.linalg.solve(A, b); return dict(zip(teams, s[:k])), s[k]

def build():
    d = load(); teams = sorted(GEO)
    season_start = d.groupby("season").date.min().to_dict()
    feats = {}
    HL = 45.0  # vida media en días para las ponderaciones
    for dt, g in d.groupby("date"):
        past = d[d.date < dt]
        if len(past) < 50: continue
        age = (dt - past.date).dt.days.values.astype(float)
        w = 0.5**(age/HL)
        # en cambio de temporada, los partidos de temporadas previas pesan menos
        prev = (past.season != g.season.iloc[0]).values; w = np.where(prev, w*0.5, w)
        mk, mk_c = ridge_ratings(past, w, -past.close_spread_home.values, 2.0, teams)    # rating de mercado (cierre)
        mo, mo_c = ridge_ratings(past, w, -past.open_spread_home.values, 2.0, teams)     # rating de mercado (apertura)
        pf, pf_c = ridge_ratings(past, w, past.margin.values, 8.0, teams)                 # rating de rendimiento
        tk, tk_c = sum_ratings(past, w, past.close_total.values, 2.0, teams)             # ritmo/total de mercado
        tp, tp_c = sum_ratings(past, w, past.pts.values, 8.0, teams)                      # total real
        for i, r in g.iterrows():
            h, a = r.home_team, r.away_team
            feats[i] = dict(mk_diff=mk_c + mk[h]-mk[a], mo_diff=mo_c + mo[h]-mo[a], pf_diff=pf_c + pf[h]-pf[a],
                            tk_sum=tk_c + tk[h]+tk[a], tp_sum=tp_c + tp[h]+tp[a], n_past=len(past))
    F = pd.DataFrame.from_dict(feats, orient="index")
    d = d.join(F)
    # ----- Elo con margen -----
    elo = {t: 1500.0 for t in teams}; cur = None; e_h = []
    for i, r in d.iterrows():
        if r.season != cur:
            elo = {t: 1500 + 0.75*(v-1500) for t, v in elo.items()}; cur = r.season
        h, a = r.home_team, r.away_team; dlt = elo[h] + 70 - elo[a]; e_h.append(dlt)
        exp = 1/(1+10**(-dlt/400)); res = 1.0 if r.margin > 0 else 0.0
        mov = ((abs(r.margin)+3)**0.8)/(7.5+0.006*(dlt if r.margin > 0 else -dlt))
        k = 20*mov*(res-exp); elo[h] += k; elo[a] -= k
    d["elo_diff"] = e_h
    # ----- calendario, descanso, viaje, forma (por equipo) -----
    rows = []
    for i, r in d.iterrows():
        rows.append((i, r.home_team, 1, r.home_team, r)); rows.append((i, r.away_team, 0, r.home_team, r))
    L = pd.DataFrame([dict(i=i, team=t, home=hm, venue=v, t=r.t, date=r.date, season=r.season,
                           mar=(r.margin if hm else -r.margin),
                           ats_close=((r.margin + r.close_spread_home) if hm else -(r.margin + r.close_spread_home)),
                           mvf=(-(r.mv_spread) if hm else r.mv_spread),  # >0: línea se movió a favor del equipo
                           mvt=r.mv_total, totm=r.pts - r.close_total, pf=(r.home_score if hm else r.away_score),
                           pa=(r.away_score if hm else r.home_score)) for i, t, hm, v, r in rows]).sort_values(["team", "t"])
    out = []
    for t, g in L.groupby("team"):
        g = g.copy()
        prev_date = g.date.shift(1); prev_venue = g.venue.shift(1); prev_season = g.season.shift(1)
        g["rest"] = (g.date - prev_date).dt.days.where(prev_season == g.season).fillna(7).clip(upper=7)
        g["b2b"] = (g.rest == 1).astype(int)
        dates = g.date.values
        g["g4"] = [((dates[:k] >= dates[k]-np.timedelta64(3, "D"))).sum() for k in range(len(g))]   # partidos previos en 3 días previos
        g["g7"] = [((dates[:k] >= dates[k]-np.timedelta64(6, "D"))).sum() for k in range(len(g))]
        g["three_in_four"] = (g.g4 >= 2).astype(int)
        g["travel"] = [km(pv, v) if isinstance(pv, str) else 0 for pv, v in zip(prev_venue, g.venue)]
        g["tz_shift"] = [abs(GEO[v][2]-GEO[pv][2]) if isinstance(pv, str) else 0 for pv, v in zip(prev_venue, g.venue)]
        # racha de partidos fuera consecutivos
        rt = []; c = 0
        for hm in g.home.values: c = 0 if hm else c+1; rt.append(c)
        g["road_trip"] = rt
        for col, n in [("mar", 10), ("ats_close", 10), ("mvf", 10), ("mvt", 10), ("totm", 10), ("pf", 10), ("pa", 10)]:
            g[f"{col}_r{n}"] = g.groupby("season")[col].transform(lambda s: s.shift(1).rolling(n, min_periods=3).mean())
        g["mvf_r30"] = g.groupby("season")["mvf"].transform(lambda s: s.shift(1).rolling(30, min_periods=5).mean())
        g["gp"] = g.groupby("season").cumcount()
        out.append(g)
    L = pd.concat(out)
    cols = ["rest", "b2b", "g7", "three_in_four", "travel", "tz_shift", "road_trip", "mar_r10", "ats_close_r10",
            "mvf_r10", "mvf_r30", "mvt_r10", "totm_r10", "pf_r10", "pa_r10", "gp"]
    H = L[L.home == 1].set_index("i")[cols].add_prefix("h_"); A = L[L.home == 0].set_index("i")[cols].add_prefix("a_")
    d = d.join(H).join(A)
    d["rest_diff"] = d.h_rest - d.a_rest; d["b2b_diff"] = d.h_b2b - d.a_b2b
    d["day_of_season"] = (d.date - d.season.map(season_start)).dt.days
    d["month"] = d.date.dt.strftime("%Y-%m")
    d.to_parquet(f"{OUT}/features.parquet"); print(d.shape); return d
if __name__ == "__main__":
    build()
