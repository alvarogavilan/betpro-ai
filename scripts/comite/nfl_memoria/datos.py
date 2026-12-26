"""Tabla por equipo y partido con lo que se sabe ANTES del saque. Uso: python3 -I datos.py <games.csv> <dir nflverse-data> <dir cfb s*.csv> <era5.jsonl.gz> <prev.jsonl.gz> <salida.pkl>"""
import sys, glob, gzip, json, re, collections
import numpy as np, pandas as pd
GAMES, B, CFB, ERA, PREV, OUT = sys.argv[1:7]
g = pd.read_csv(GAMES); g['jugado'] = g.result.notna(); g = g[g.spread_line.notna() & g.total_line.notna()].copy()
g['fecha'] = pd.to_datetime(g.gameday); g['surface'] = g.surface.fillna('').str.strip()
g = g.sort_values(['fecha', 'gametime', 'game_id']).reset_index(drop=True)
dec = lambda s: np.where(s > 0, 1 + s / 100, 1 + 100 / s.abs())
for c, n in (('under_odds', 'qu'), ('over_odds', 'qo'), ('home_spread_odds', 'qh'), ('away_spread_odds', 'qa')):
    q = pd.Series(dec(g[c]), g.index); g[n] = q.where(q.between(1.6, 2.3), 1.909)
FR = {'OAK': 'LV', 'SD': 'LAC', 'STL': 'LA', 'JAC': 'JAX', 'LAR': 'LA', 'BLT': 'BAL', 'CLV': 'CLE', 'ARZ': 'ARI', 'HST': 'HOU', 'SL': 'LA'}
fr = lambda s: s.replace(FR)
# ---- tabla por equipo
L = []
for loc in (True, False):
    a, b = ('home', 'away') if loc else ('away', 'home')
    L.append(pd.DataFrame({'gid': g.game_id, 'fecha': g.fecha, 'season': g.season, 'week': g.week, 'local': loc, 'team': fr(g[a + '_team']), 'opp': fr(g[b + '_team']),
        'rest': g[a + '_rest'], 'qb': g[a + '_qb_id'], 'coach': g[a + '_coach'], 'stadium_id': g.stadium_id, 'surface': g.surface, 'roof': g.roof}))
T = pd.concat(L).sort_values(['team', 'fecha']).reset_index(drop=True)
key = ['season', 'week', 'team']
# ---- alineaciones semanales → titulares habituales y bajas
GR = {'LT': 'OL', 'LG': 'OL', 'C': 'OL', 'RG': 'OL', 'RT': 'OL', 'LOT': 'OL', 'ROT': 'OL', 'OC': 'OL', 'T': 'OL', 'G': 'OL', 'WR': 'WR', 'LWR': 'WR', 'RWR': 'WR', 'SE': 'WR', 'FL': 'WR', 'TE': 'TE', 'RB': 'RB', 'HB': 'RB',
      'CB': 'CB', 'LCB': 'CB', 'RCB': 'CB', 'SS': 'S', 'FS': 'S', 'S': 'S',
      'LDE': 'FR', 'RDE': 'FR', 'DE': 'FR', 'LDT': 'FR', 'RDT': 'FR', 'DT': 'FR', 'NT': 'FR', 'MLB': 'FR', 'WLB': 'FR', 'SLB': 'FR', 'LILB': 'FR', 'RILB': 'FR', 'ILB': 'FR', 'OLB': 'FR', 'LOLB': 'FR', 'ROLB': 'FR', 'LB': 'FR'}
D = []
for y in range(2001, 2027):
    d = pd.read_parquet(f'{B}/depth_charts/depth_charts_{y}.parquet')
    if 'depth_position' in d:
        d = d.rename(columns={'club_code': 'team', 'depth_position': 'pos'}); d['rk'] = pd.to_numeric(d.depth_team, errors='coerce'); d = d[d.week.notna()]; d['week'] = d.week.astype(int)
        # semana 1 en eliminatorias: nflverse numera seguido
        d['season'] = y; d['pos'] = d.pos.astype(str).str.strip(); d['team'] = fr(d.team); D.append(d[['season', 'week', 'team', 'gsis_id', 'pos', 'rk']])
    else:
        d['dt'] = pd.to_datetime(d.dt, utc=True).dt.tz_localize(None); d['team'] = fr(d.team); t = T[T.season == y]
        for tm, dd in d.groupby('team'):
            f = np.array(sorted(dd.dt.unique()))
            for r in t[t.team == tm].itertuples():
                k = f[f < np.datetime64(r.fecha + pd.Timedelta(hours=12))]   # foto anterior al mediodía del día del partido
                if not len(k) or (r.fecha - pd.Timestamp(k[-1])).days > 9: continue
                x = dd[dd.dt == k[-1]]; D.append(pd.DataFrame({'season': y, 'week': r.week, 'team': tm, 'gsis_id': x.gsis_id, 'pos': x.pos_abb, 'rk': x.pos_rank}))
D = pd.concat(D).dropna(subset=['gsis_id']); D['gsis_id'] = D.gsis_id.astype(str).str.strip()
en_carta = D.groupby(key).gsis_id.agg(set).to_dict()
D['gr'] = D.pos.map(GR); LS = D[(D.pos == 'LS') & (D.rk == 1)].drop_duplicates(key).set_index(key).gsis_id.to_dict()
I = pd.concat([pd.read_parquet(f'{B}/injuries/injuries_{y}.parquet').assign(season=y) for y in range(2009, 2027)]); I = I[I.week.notna()]; I['week'] = I.week.astype(int); I['team'] = fr(I.team)
fuera = I[I.report_status.isin(['Out', 'Doubtful'])].groupby(key).gsis_id.agg(set).to_dict()
txt = (I.report_primary_injury.fillna('') + ' ' + I.report_secondary_injury.fillna('') + ' ' + I.practice_primary_injury.fillna('') + ' ' + I.practice_secondary_injury.fillna('')).str.lower()
ill = I[txt.str.contains('illness|flu') & ~txt.str.contains('not injury')].groupby(key).gsis_id.nunique().to_dict()
tocado = I[(I.report_status == 'Questionable')].groupby(key).gsis_id.agg(set).to_dict()
limit = I[(~I.report_status.isin(['Out', 'Doubtful'])) & I.practice_status.fillna('').str.contains('Limited|Did Not') & I.report_primary_injury.notna()].groupby(key).gsis_id.agg(set).to_dict()
W = pd.concat([pd.read_parquet(f'{B}/weekly_rosters/roster_weekly_{y}.parquet', columns=['season', 'week', 'team', 'gsis_id', 'status']) for y in range(2016, 2027)]); W['team'] = fr(W.team)
noact = W[~W.status.isin(['ACT', 'INA', 'DEV'])].groupby(key).gsis_id.agg(set).to_dict()
S = D[(D.rk == 1) & D.gr.notna()]; S1 = {k: list(zip(x.gsis_id, x.gr, x.pos)) for k, x in S.groupby(key)}
rows = []
for (tm, se), t in T.groupby(['team', 'season']):
    cnt = collections.defaultdict(collections.Counter); posi = collections.defaultdict(collections.Counter); n = 0
    for r in t.itertuples():
        k = (se, r.week, tm); o = {'gid': r.gid, 'team': tm}; carta = en_carta.get(k)
        if n >= 2 and carta and k in S1:
            f = fuera.get(k, set()); na = noact.get(k, set()); us = [(p, c.most_common(1)[0][0]) for p, c in cnt.items() if sum(c.values()) >= .5 * n]
            baja = [(p, gr) for p, gr in us if p in f or p not in carta or p in na]
            c = collections.Counter(gr for _, gr in baja); o.update({'b_' + x: c.get(x, 0) for x in ('OL', 'WR', 'TE', 'RB', 'CB', 'S', 'FR')}); o['hab'] = len(us)
            pb = [posi[p].most_common(1)[0][0] for p, _ in baja]; o['b_C'] = sum(x in ('C', 'OC') for x in pb); o['b_LT'] = sum(x in ('LT', 'LOT') for x in pb)
        if k in S1:
            n += 1
            for p, gr, po in {(p, gr): (p, gr, po) for p, gr, po in S1[k]}.values(): cnt[p][gr] += 1; posi[p][po] += 1
        if (se >= 2009): o['ill'] = ill.get(k, 0); o['qb_q'] = r.qb in tocado.get(k, set()); o['qb_l'] = r.qb in limit.get(k, set())
        o['ls'] = LS.get(k); rows.append(o)
T = T.merge(pd.DataFrame(rows), on=['gid', 'team'], how='left')
# ---- pateadores
K = []; ST = []
for y in range(1999, 2027):
    d = pd.read_parquet(f'{B}/stats_player/stats_player_week_{y}.parquet'); d['team'] = fr(d.team)
    k = d[(d.fg_att.fillna(0) + d.pat_att.fillna(0)) > 0]; K.append(k[['season', 'week', 'team', 'player_id', 'position', 'fg_made_list', 'fg_missed_list', 'fg_blocked_list', 'pat_made', 'pat_att']].assign(n=k.fg_att.fillna(0) + k.pat_att.fillna(0)))
    p = d[d.pt_att.fillna(0) > 0].sort_values('pt_att').drop_duplicates(key, keep='last'); ST.append(p[key + ['player_id']])
    x = d.groupby(key).agg(at=('attempts', 'sum'), sk=('sacks_suffered', 'sum'), ca=('carries', 'sum')).reset_index(); x['of'] = x['at'] + x.sk + x.ca; x['pase'] = (x['at'] + x.sk) / x.of.clip(lower=1)
    K[-1].attrs = {}; D.attrs = {}; (locals().setdefault('X', [])).append(x[key + ['of', 'pase']])
K = pd.concat(K); X = pd.concat(X); P = pd.concat(ST).rename(columns={'player_id': 'punter'})
T = T.merge(X, on=key, how='left').merge(P, on=key, how='left')
T = T.merge(X.rename(columns={'team': 'opp', 'of': 'def_jug', 'pase': 'x'})[['season', 'week', 'opp', 'def_jug']], on=['season', 'week', 'opp'], how='left')
main = K[K.position == 'K'].sort_values('n').drop_duplicates(key, keep='last')[key + ['player_id']].rename(columns={'player_id': 'k_hoy'}); T = T.merge(main, on=key, how='left')
kk = []
for r in K.itertuples():
    for lst, v in ((r.fg_made_list, 1), (r.fg_missed_list, 0), (r.fg_blocked_list, 0)):
        if isinstance(lst, str):
            for s in re.split('[;,]', lst):
                if s.strip().isdigit(): kk.append((r.season, r.week, r.team, r.player_id, int(s), v))
FG = pd.DataFrame(kk, columns=['season', 'week', 'team', 'kid', 'dist', 'ok'])
# esperado por distancia: tabla suave con las 5 temporadas anteriores (1999-2003: las 3 primeras disponibles)
FG['b'] = (FG.dist // 5).clip(3, 12); FG['esp'] = np.nan
for y in range(1999, 2027):
    h = FG[FG.season.between(y - 5, y - 1)] if y >= 2001 else FG[FG.season <= 2000]
    m = h.groupby('b').ok.agg(['sum', 'count']); FG.loc[FG.season == y, 'esp'] = FG.b.map((m['sum'] + 5 * .7) / (m['count'] + 5))
FG['res'] = (FG.ok - FG.esp) * 3
FG = FG.merge(T[key + ['gid', 'fecha', 'stadium_id']], on=key, how='inner')
T = T.sort_values(['team', 'fecha']).reset_index(drop=True); gt = T.groupby('team'); gs = T.groupby(['team', 'season'])
for c in ('k_hoy', 'punter', 'ls'): T[c] = T[c].fillna(gs[c].shift(1))   # si hoy no pateó: el de la semana pasada
for c in ('k_hoy', 'punter', 'ls'):
    pr = T.groupby(['team', 'season'])[c].shift(1); vis = set(); nuevo = []
    for t, s, v, p in zip(T.team, T.season, T[c], pr): nuevo.append(isinstance(v, str) and isinstance(p, str) and v != p and (t, v) not in vis); vis.add((t, v)) if isinstance(v, str) else None
    T['nuevo_' + c] = nuevo
T['prev_def'] = gs.def_jug.shift(1); T['prev_stad'] = gs.stadium_id.shift(1); T['pase16'] = gt.pase.transform(lambda s: s.shift(1).rolling(16, min_periods=6).mean())
# superficie habitual (local, últimos partidos en casa)
T['hierba'] = T.surface.isin(['grass', 'dessograss']); own = T[T.local].groupby(['team', 'season']).hierba.mean().rename('casa_h'); T = T.merge(own.reset_index(), on=['team', 'season'], how='left')
# QB que vuelve: titular habitual (≥1 partido esta temporada o ≥8 la pasada) sin ser titular ≥3 partidos del equipo
v = []; last = {}
for (tm,), t in T.groupby(['team']):
    st = {}; nq = collections.Counter()
    for i, r in enumerate(t.itertuples()): v.append((r.gid, tm, (i - st[r.qb] - 1) if r.qb in st and nq[r.qb] >= 4 else 0)); st[r.qb] = i; nq[r.qb] += 1
T = T.merge(pd.DataFrame(v, columns=['gid', 'team', 'qb_ausente']), on=['gid', 'team'])
# ---- universitario en la misma sede
SEDE = {'MIA00': 'Hard Rock', 'PIT00': 'Heinz|Acrisure', 'TAM00': 'Raymond James', 'PHI00': 'Lincoln Financial', 'SDG00': 'Qualcomm', 'CHI98': 'Soldier Field', 'SFO01': "Levi's", 'NAS00': 'Nissan', 'CAR00': 'Bank of America', 'WAS00': 'Northwest Stadium', 'HOU00': 'NRG', 'DEN00': 'Mile High', 'JAX00': 'EverBank', 'KAN00': 'Arrowhead', 'BAL00': 'M&T', 'GNB00': 'Lambeau', 'MIN98': 'Huntington Bank'}
C = pd.concat([pd.read_csv(f, usecols=['start_date', 'venue'], low_memory=False) for f in sorted(glob.glob(CFB + '/s20*.csv'))]); C['d'] = (pd.to_datetime(C.start_date, utc=True, errors='coerce') - pd.Timedelta(hours=6)).dt.tz_localize(None).dt.normalize()
dias = {s: set(C.d[C.venue.fillna('').str.contains(p)]) for s, p in SEDE.items()}
g['uni'] = [min([k for k in range(0, 4) if (f - pd.Timedelta(days=k)) in dias.get(s, ())] or [99]) for f, s in zip(g.fecha, g.stadium_id)]
# ---- tiempo
def carga(f): return {r['game_id']: r['h'] for r in map(json.loads, gzip.open(f, 'rt'))}
e, p = carga(ERA), carga(PREV)
def w(gid, s):
    h = p.get(gid) if s >= 2022 else e.get(gid); return h or {}
H = [w(a, b) for a, b in zip(g.game_id, g.season)]; num = lambda h, k: [x for x in h.get(k, []) if x is not None]
g['viento'] = [num(h, 'wind_speed_10m')[0] if num(h, 'wind_speed_10m') else np.nan for h in H]
g['ll_tot'] = [sum(num(h, 'precipitation')) if num(h, 'precipitation') else np.nan for h in H]; g['ll_max'] = [max(num(h, 'precipitation')) if num(h, 'precipitation') else np.nan for h in H]
g['aire'] = g.roof.isin(['outdoors', 'open'])
pd.to_pickle({'g': g, 'T': T, 'FG': FG}, OUT)
if __name__ == '__main__':
    print('partidos', len(g), 'jugados', g.jugado.sum()); print(T.groupby('season')[['b_OL', 'b_C', 'b_LT', 'b_WR', 'b_TE', 'b_RB', 'b_CB', 'b_S', 'b_FR', 'hab', 'ill', 'qb_q', 'qb_l', 'nuevo_k_hoy', 'nuevo_punter', 'nuevo_ls', 'prev_def', 'pase16']].mean().round(2).to_string())
    print('FG', len(FG), FG.groupby('season').agg(ok=('ok', 'mean'), esp=('esp', 'mean')).round(3).T.to_string()); print('universitario', g[g.uni <= 2].groupby(['season', 'uni']).size().unstack().fillna(0).T.to_string()); print('sedes', g[g.uni <= 1].stadium_id.value_counts().to_dict())
    print(g.groupby('season')[['viento', 'll_tot']].count().T.to_string()); print((T.qb_ausente >= 3).groupby(T.season).sum().to_dict())
