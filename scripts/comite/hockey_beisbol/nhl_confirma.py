"""Anexo 2, un solo intento: NHL oct-2022 a feb-2024 (dato no visto), local que no jugó ayer contra visitante que jugó ayer → local. Uso: python3 nhl_confirma.py <hockeybeis__nhl.jsonl.gz> <nhl.pkl> <porteros>"""
import sys, os, json, gzip; import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from motor import am, inf, tx
PR = ['Bet365', 'ESPN BET', 'DraftKings', 'Draft Kings', 'Caesars Sportsbook (New Jersey)', 'Caesars Sportsbook (Colorado)', 'BetfairSportsbook', 'Unibet', 'MGM', 'Westgate', 'Caesars Sportsbook', 'DraftKings (old)', 'PointsBet', 'SugarHouse']; X = []; fl = lambda x: 100. if x == 'EVEN' else float(x)
for l in gzip.open(sys.argv[1], 'rt'):
    r = json.loads(l); dos = lambda o: 1 <= sum(1 / float(am(np.array([fl(o[k])]))[0]) for k in ('ml', 'mv')) <= 1.1; c = {o['casa']: o for o in r['odds'] if o['ml'] and o['mv'] and 'Live' not in (o['casa'] or '') and dos(o)}; p = next((q for q in PR if q in c), None)
    if r['est'] == 'STATUS_FINAL': X.append((pd.Timestamp(r['t']).tz_convert('America/New_York').tz_localize(None).normalize(), r['t'], r['h'], r['a'], float(r['gl']), float(r['gv']), p, *((fl(c[p]['ml']), fl(c[p]['mv'])) if p else (np.nan,) * 2)))
D = pd.DataFrame(X, columns=['f', 't', 'h', 'a', 'gl', 'gv', 'casa', 'ml', 'mv']).drop_duplicates(['f', 'h']).sort_values('t').reset_index(drop=True); D['qh'], D['qa'] = am(D.ml.values), am(D.mv.values); D.loc[~(1 / D.qh + 1 / D.qa).between(1, 1.1), ['qh', 'qa']] = np.nan
u = {}; bl, bv = [], []
for r in D.itertuples():
    for e, o in ((r.h, bl), (r.a, bv)): o.append(e in u and (r.f - u[e]).days == 1); u[e] = r.f
D['bl'], D['bv'] = bl, bv; D['uL'] = np.where(D.gl > D.gv, D.qh - 1, -1.) + 0 * D.qh; D['uV'] = np.where(D.gv > D.gl, D.qa - 1, -1.) + 0 * D.qa; D['p'] = (1 / D.qh) / (1 / D.qh + 1 / D.qa); D['y'] = D.gl > D.gv
N = pd.read_pickle(sys.argv[2]); ya = set(N[N.qh.notna()].fecha.dt.strftime('%Y-%m-%d')); D['nuevo'] = ~D.f.dt.strftime('%Y-%m-%d').isin(ya); G = D[D.nuevo & D.qh.notna()]
print('partidos', len(D), 'con cuota y no vistos', len(G), G.f.min().date(), G.f.max().date(), G.casa.value_counts().to_dict()); g = G[G.bv & ~G.bl]
print('todos los locales', tx(inf(G.uL)), '\nCONFIRMACIÓN local fresco contra visitante cansado → local', tx(inf(g.uL)), f'gana {100*g.y.mean():.1f}% · precio {100*g.p.mean():.1f}%', '\n  cuota 3 % peor', tx(inf(g.uL - .03 * (g.uL + 1) * (g.uL > 0))), '\n  por temporada', {int(y): (len(x), round(100 * x.uL.mean())) for y, x in g.groupby(np.where(g.f.dt.month >= 8, g.f.dt.year, g.f.dt.year - 1))})
o = G[G.bl & ~G.bv]; print('al revés: local cansado contra visitante fresco → visitante', tx(inf(o.uV)))
