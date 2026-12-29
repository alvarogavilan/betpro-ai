"""NFL: línea de 2.ª mitad (SBR) + lo ocurrido en la 1.ª mitad (nflverse). Uso: python3 -I nfl_base.py <dir html> <games.csv> <dir pbp> <era5.jsonl.gz> <salida.pkl>"""
import sys, glob, re, os, gzip, json
import numpy as np, pandas as pd
H, G, P, ERA, O = sys.argv[1:6]
def n(x):
    s = str(x).strip().lower()
    if s in ('pk', 'p', "pk'", '-pk'): return 0.
    try: return float(s)
    except Exception: return np.nan
R = []
for f in sorted(glob.glob(H + '/nfl-odds-*')):
    y0 = int(re.search(r'(\d{4})-\d\d', f)[1]); q = [[re.sub('<[^>]+>', '', x).strip() for x in re.findall(r'<td.*?</td>', r, re.S)] for r in re.findall(r'<tr.*?</tr>', open(f, errors='ignore').read(), re.S)]
    c = {k: i for i, k in enumerate(q[0])}; q = [x for x in q[1:] if len(x) == len(c) and x[c['VH']] in 'VHN']; i = 0
    while i < len(q) - 1:
        a, b = q[i], q[i + 1]
        if (a[c['VH']], b[c['VH']]) not in (('V', 'H'), ('N', 'N')): i += 1; continue
        i += 2; md = int(a[c['Date']]); g = lambda x, k: n(x[c[k]])
        l, s = g(b, '2H'), g(a, '2H'); cl, cv = g(b, 'Close'), g(a, 'Close')
        R.append(dict(gameday='%d-%02d-%02d' % (y0 + (md < 800), md // 100, md % 100), home_score=g(b, 'Final'), away_score=g(a, 'Final'), h1=g(b, '1st') + g(b, '2nd'), v1=g(a, '1st') + g(a, '2nd'), l2=max(l, s), s2=(-min(l, s) if l < s else min(l, s)), tc=max(cl, cv), sc=(-min(cl, cv) if cl < cv else min(cl, cv))))
S = pd.DataFrame(R); g = pd.read_csv(G); g = g[g.season.between(2007, 2021) & g.home_score.notna()]
k = ['gameday', 'home_score', 'away_score']; S = S[~S.duplicated(k, keep=False)]; g = g[~g.duplicated(k, keep=False)]; D = g.merge(S, on=k); print('SBR', len(S), 'nflverse', len(g), 'unidos', len(D)); L = []
for y in range(2007, 2022):
    d = pd.read_parquet(f'{P}/{y}.parquet', columns=['game_id', 'play_id', 'qtr', 'home_team', 'away_team', 'posteam', 'defteam', 'play_type', 'yards_gained', 'first_down', 'fixed_drive', 'fumble_lost', 'interception', 'td_team', 'touchdown', 'qb_dropback', 'home_opening_kickoff', 'passer_player_id', 'field_goal_result', 'epa', 'total_home_score', 'total_away_score', 'penalty', 'yardline_100', 'home_timeouts_remaining'])
    x = d[d.qtr <= 2]; o = x.groupby('game_id').agg(p1h=('total_home_score', 'max'), p1a=('total_away_score', 'max'), hok=('home_opening_kickoff', 'first')); of = x[x.play_type.isin(['pass', 'run'])]
    for s, t in (('h', 'home_team'), ('a', 'away_team')):
        q = of[of.posteam == of[t]]; u = q.groupby('game_id'); o[s + '_jug'] = u.size(); o[s + '_yd'] = u.yards_gained.sum(); o[s + '_fd'] = u.first_down.sum(); o[s + '_ser'] = u.fixed_drive.nunique(); o[s + '_pas'] = u.qb_dropback.mean(); o[s + '_epa'] = u.epa.sum(); o[s + '_int'] = u.interception.sum()
        o[s + '_fum'] = x[x.posteam == x[t]].groupby('game_id').fumble_lost.sum(); z = x[(x.touchdown == 1) & (x.td_team == x[t])]; o[s + '_tdx'] = z[~((z.play_type.isin(['pass', 'run'])) & (z.posteam == z.td_team))].groupby('game_id').size()
        o[s + '_fg0'] = x[(x.posteam == x[t]) & x.field_goal_result.isin(['missed', 'blocked'])].groupby('game_id').size(); w = q[q.passer_player_id.notna()].groupby('game_id').passer_player_id; o[s + '_qb1'] = w.first(); o[s + '_qbu'] = w.last(); o[s + '_rz'] = q[q.yardline_100 <= 20].groupby('game_id').fixed_drive.nunique()
    kk = d[(d.qtr == 3) & (d.play_type == 'kickoff')].drop_duplicates('game_id'); o['rec2'] = (kk.posteam == kk.home_team).groupby(kk.game_id).first().astype(float); L.append(o.reset_index())
X = pd.concat(L); c = [a for a in X if a[-4:] in ('_tdx', '_fg0', '_fum', '_int') or a.endswith('_rz')]; X[c] = X[c].fillna(0); D = D.merge(X, on='game_id'); D['ok1'] = (D.p1h == D.h1) & (D.p1a == D.v1); print('1.ª mitad SBR = nflverse', D.ok1.mean().round(4)); D = D[D.ok1 & D.l2.between(10, 38) & (D.s2.abs() < 15)].copy()
print('recibe la 2.ª: coincide con el contrario del saque inicial', ((D.hok == 1) != (D.rec2 == 1))[D.rec2.notna()].mean().round(3)); D['p1'] = D.h1 + D.v1; D['zt'] = D.home_score + D.away_score - D.p1 - D.l2; D['zs'] = D.home_score - D.away_score - D.h1 + D.v1 + D.s2; D['aire'] = D.roof.isin(['outdoors', 'open'])
E = {}
for l in gzip.open(ERA, 'rt'): r = json.loads(l); E[r['game_id']] = np.nanmean([np.nan if v is None else v for v in ((r.get('h') or {}).get('wind_speed_10m') or [])[:2]] or [np.nan])
D['era'] = D.game_id.map(E); q = D[D.aire & D.era.notna() & D.wind.notna()]; print('viento nflverse frente a ERA5: correlación', round(q.wind.corr(q.era), 2)); r = q.groupby('stadium').apply(lambda x: pd.Series(dict(n=len(x), r=x.wind.corr(x.era), dif=(x.wind - x.era).mean()))); print(r[r.n >= 25].sort_values('r').head(6).round(2)); print('cierre SBR − nflverse: total', (D.tc - D.total_line).abs().mean().round(2), 'hándicap', (D.sc + D.spread_line).abs().mean().round(2), '| z total', D.zt.mean().round(2), D.zt.std().round(1), 'z hcp', D.zs.mean().round(2), D.zs.std().round(1), 'n', len(D)); D.to_pickle(O)
