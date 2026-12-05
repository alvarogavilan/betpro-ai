"""Gran cálculo · datos: football-data (22 ligas, 2005-2027, cuotas Bet365/Pinnacle/media de apertura y cierre)
+ Transfermarkt (valor de mercado de plantillas y de los onces titulares, 11 ligas, 2012-2026).
Todo lo que se calcula para un partido usa SOLO información anterior al partido (salvo el once titular, que se
publica ~1 h antes y solo se usa en los experimentos que apuestan a la cuota de cierre)."""
import os, glob, math, difflib, unicodedata, re
from collections import defaultdict, deque
import numpy as np, pandas as pd

COLS = ['Div', 'Date', 'HomeTeam', 'AwayTeam', 'FTHG', 'FTAG', 'HTHG', 'HTAG', 'B365H', 'B365D', 'B365A', 'PSH', 'PSD', 'PSA',
        'AvgH', 'AvgD', 'AvgA', 'MaxH', 'MaxD', 'MaxA', 'BbAvH', 'BbAvD', 'BbAvA', 'BbMxH', 'BbMxD', 'BbMxA',
        'B365>2.5', 'B365<2.5', 'P>2.5', 'P<2.5', 'Avg>2.5', 'Avg<2.5', 'BbAv>2.5', 'BbAv<2.5',
        'B365CH', 'B365CD', 'B365CA', 'PSCH', 'PSCD', 'PSCA', 'AvgCH', 'AvgCD', 'AvgCA', 'B365C>2.5', 'B365C<2.5', 'PC>2.5', 'PC<2.5',
        'HS', 'AS', 'HST', 'AST', 'HC', 'AC', 'HR', 'AR']
TM2FD = {'GB1': 'E0', 'ES1': 'SP1', 'IT1': 'I1', 'FR1': 'F1', 'TR1': 'T1', 'L1': 'D1', 'NL1': 'N1', 'PO1': 'P1', 'BE1': 'B1', 'GR1': 'G1', 'SC1': 'SC0'}

def futbol_data(d):
    dfs = []
    for f in sorted(glob.glob(os.path.join(d, '*.csv'))):
        try: x = pd.read_csv(f, encoding='latin1', on_bad_lines='skip')
        except Exception: continue
        x.columns = [str(c).replace('\ufeff', '').replace('ï»¿', '').strip() for c in x.columns]
        x = x.reindex(columns=COLS); x['Div'] = os.path.basename(f).split('_')[0]   # el BOM de 2024+ borraba la columna Div
        x['temporada'] = os.path.basename(f).split('_')[1][:4]; dfs.append(x)
    D = pd.concat(dfs, ignore_index=True)
    D['f'] = pd.to_datetime(D.Date, dayfirst=True, errors='coerce', format='mixed')
    for c in COLS[4:]: D[c] = pd.to_numeric(D[c], errors='coerce')
    for a, b in [('AvgH', 'BbAvH'), ('AvgD', 'BbAvD'), ('AvgA', 'BbAvA'), ('MaxH', 'BbMxH'), ('MaxD', 'BbMxD'), ('MaxA', 'BbMxA'), ('Avg>2.5', 'BbAv>2.5'), ('Avg<2.5', 'BbAv<2.5')]:
        D[a] = D[a].fillna(D[b])
    D = D.dropna(subset=['f', 'FTHG', 'FTAG', 'B365H', 'B365D', 'B365A']).sort_values('f').reset_index(drop=True)
    D = D.drop_duplicates(['Div', 'f', 'HomeTeam', 'AwayTeam']).reset_index(drop=True)
    # temporada que empieza (jul-jun)
    D['ano_t'] = np.where(D.f.dt.month >= 7, D.f.dt.year, D.f.dt.year - 1)
    return D

def elo_forma(D):
    R = {}; eh = []; fh = []; fa = []; gh = []; ga = []; dh = []; da = []
    FG = defaultdict(lambda: deque(maxlen=6)); GL = defaultdict(lambda: deque(maxlen=10)); UL = {}
    for r in D.itertuples():
        kh, ka = (r.Div, r.HomeTeam), (r.Div, r.AwayTeam)
        a, b = R.get(kh, 1500.0), R.get(ka, 1500.0)
        p = 1 / (1 + 10 ** (-(a + 60 - b) / 400)); eh.append(p)
        fh.append(np.mean(FG[kh]) if len(FG[kh]) >= 3 else np.nan); fa.append(np.mean(FG[ka]) if len(FG[ka]) >= 3 else np.nan)
        gh.append(np.mean(GL[kh]) if len(GL[kh]) >= 4 else np.nan); ga.append(np.mean(GL[ka]) if len(GL[ka]) >= 4 else np.nan)
        dh.append((r.f - UL[kh]).days if kh in UL else np.nan); da.append((r.f - UL[ka]).days if ka in UL else np.nan)
        s = 1.0 if r.FTHG > r.FTAG else 0.5 if r.FTHG == r.FTAG else 0.0
        k = 20 * (1 + abs(r.FTHG - r.FTAG)) ** 0.5
        R[kh] = a + k * (s - p); R[ka] = b - k * (s - p)
        FG[kh].append(r.FTHG - r.FTAG); FG[ka].append(r.FTAG - r.FTHG)
        GL[kh].append(r.FTHG + r.FTAG); GL[ka].append(r.FTHG + r.FTAG); UL[kh] = UL[ka] = r.f
    D['elo_h'] = eh; D['forma_h'] = fh; D['forma_a'] = fa; D['goles_h'] = gh; D['goles_a'] = ga
    D['desc_h'] = np.clip(dh, 0, 30); D['desc_a'] = np.clip(da, 0, 30)
    return D

def _norm(s):
    s = unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'\b(fc|cf|ac|as|sc|sv|vfb|vfl|tsg|afc|ssc|rc|rcd|cd|ud|sd|ca|club|de|calcio|football|futbol|1\.|fk|sk|kv|krc|kaa|rsc|royal|sporting|olympique|stade|as)\b', ' ', s)
    return re.sub(r'[^a-z0-9]', '', s)

def transfermarkt(d, D):
    """Añade a D (por partido) el valor de plantilla reciente y el valor del once titular de cada equipo."""
    g = pd.read_csv(os.path.join(d, 'games.csv.gz'), usecols=['game_id', 'competition_id', 'date', 'home_club_id', 'away_club_id', 'home_club_goals', 'away_club_goals', 'home_club_name', 'away_club_name'])
    g['date'] = pd.to_datetime(g.date); g = g[g.competition_id.isin(TM2FD)]
    pv = pd.read_csv(os.path.join(d, 'player_valuations.csv.gz'), usecols=['player_id', 'date', 'market_value_in_eur'])
    pv['date'] = pd.to_datetime(pv.date); pv = pv.dropna().sort_values('date')
    lu = pd.read_csv(os.path.join(d, 'game_lineups.csv.gz'), usecols=['game_id', 'player_id', 'club_id', 'type', 'date'])
    lu = lu[lu.game_id.isin(set(g.game_id)) & (lu.type == 'starting_lineup')].copy(); lu['date'] = pd.to_datetime(lu.date)
    ap = pd.read_csv(os.path.join(d, 'appearances.csv.gz'), usecols=['game_id', 'player_id', 'player_club_id', 'date', 'minutes_played'])
    ap['date'] = pd.to_datetime(ap.date)
    # valor de cada jugador en la fecha (último valor publicado ANTES del partido)
    def valorar(x):
        x = x.sort_values('date'); pv2 = pv.rename(columns={'date': 'vdate'})
        m = pd.merge_asof(x, pv2.sort_values('vdate'), left_on='date', right_on='vdate', by='player_id', direction='backward', allow_exact_matches=False)
        return m
    lu = valorar(lu)
    xi = lu.groupby(['game_id', 'club_id']).agg(xi_val=('market_value_in_eur', 'sum'), xi_n=('market_value_in_eur', 'count')).reset_index()
    # plantilla reciente (conocida antes del partido): media del valor del once titular en los 5 partidos anteriores del club
    # (cualquier competición en la que Transfermarkt tenga once); ratio = once de hoy / esa media (rotaciones, bajas)
    allg = pd.read_csv(os.path.join(d, 'games.csv.gz'), usecols=['game_id', 'date']); allg['date'] = pd.to_datetime(allg.date)
    lu2 = pd.read_csv(os.path.join(d, 'game_lineups.csv.gz'), usecols=['game_id', 'player_id', 'club_id', 'type', 'date'])
    lu2 = lu2[lu2.type == 'starting_lineup'].copy(); lu2['date'] = pd.to_datetime(lu2.date); lu2 = valorar(lu2)
    xa = lu2.groupby(['club_id', 'game_id', 'date']).agg(v=('market_value_in_eur', 'sum'), n=('market_value_in_eur', 'count')).reset_index()
    xa = xa[xa.n >= 9].sort_values(['club_id', 'date'])
    xa['prev5'] = xa.groupby('club_id').v.transform(lambda s: s.shift(1).rolling(5, min_periods=3).mean())
    xa['prev20'] = xa.groupby('club_id').v.transform(lambda s: s.shift(1).rolling(20, min_periods=8).max())
    sq = {(r.game_id, r.club_id): (r.prev5, r.prev20) for r in xa.itertuples()}
    for lado, club in (('h', 'home_club_id'), ('a', 'away_club_id')):
        g['sq_' + lado] = [sq.get((a, b), (np.nan, np.nan))[0] for a, b in zip(g.game_id, g[club])]
        g['top11_' + lado] = [sq.get((a, b), (np.nan, np.nan))[1] for a, b in zip(g.game_id, g[club])]
    g = g.merge(xi.rename(columns={'club_id': 'home_club_id', 'xi_val': 'xi_h', 'xi_n': 'xin_h'}), on=['game_id', 'home_club_id'], how='left')
    g = g.merge(xi.rename(columns={'club_id': 'away_club_id', 'xi_val': 'xi_a', 'xi_n': 'xin_a'}), on=['game_id', 'away_club_id'], how='left')
    # emparejar con football-data: misma liga, fecha ±1 día, mismo marcador, nombres parecidos
    g['Div'] = g.competition_id.map(TM2FD)
    idx = defaultdict(list)
    for i, r in D[D.Div.isin(TM2FD.values())].iterrows(): idx[(r.Div, r.f.date(), int(r.FTHG), int(r.FTAG))].append(i)
    cols = ['sq_h', 'sq_a', 'top11_h', 'top11_a', 'xi_h', 'xi_a', 'xin_h', 'xin_a']
    for c in cols: D[c] = np.nan
    ok = 0
    for r in g.itertuples():
        cands = []
        for dd in (0, -1, 1):
            cands += idx.get((r.Div, (r.date + pd.Timedelta(days=dd)).date(), int(r.home_club_goals), int(r.away_club_goals)), [])
        if not cands: continue
        best = max(cands, key=lambda i: difflib.SequenceMatcher(None, _norm(D.at[i, 'HomeTeam']), _norm(r.home_club_name)).ratio() + difflib.SequenceMatcher(None, _norm(D.at[i, 'AwayTeam']), _norm(r.away_club_name)).ratio())
        for c in cols: D.at[best, c] = getattr(r, c)
        ok += 1
    print(f'Transfermarkt: {len(g)} partidos de liga, {ok} emparejados con football-data', flush=True)
    return D
