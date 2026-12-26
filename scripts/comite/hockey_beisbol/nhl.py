"""NHL 2007-26, memoria y reglas fijas del PROTOCOLO. Uso: python3 nhl.py <arbitros.jsonl.gz> <dir_sbr_html> <porteros.csv.gz> <espn1> <espn2> <rel_espn_nhl>"""
import sys, os, json, gzip; import numpy as np, pandas as pd
A = os.path.dirname(os.path.abspath(__file__)); [sys.path.insert(0, os.path.join(A, '..', d)) for d in ('sobrerreaccion', 'tenis_nhl_fisico')]; sys.path.insert(0, A)
from motor import *; import datos as SBR; from equipos_nhl import SBR_ABR
R = []
for l in gzip.open(sys.argv[1], 'rt'):
    g = json.loads(l)
    if g.get('gh') is not None: R.append(dict(id=g['gameId'], fecha=g['fecha'], tipo=g['tipo'], h=g['h'], a=g['a'], gh=g['gh'], ga=g['ga'], fin=g.get('fin'), refs=g.get('refs') or [], lins=g.get('lins') or []))
D = pd.DataFrame(R).drop_duplicates('id'); D['fecha'] = pd.to_datetime(D.fecha); D = D.sort_values(['fecha', 'id']).reset_index(drop=True); D['temp'] = D.id // 1000000
D['gol'] = D.gh + D.ga; k = D.fecha.dt.strftime('%Y-%m-%d') + '_' + D.h
S = SBR.limpiar_precios(SBR.sbr_nhl(sys.argv[2])); S['k'] = S.fecha.dt.strftime('%Y-%m-%d') + '_' + pd.Series([str(SBR_ABR(n, y)) for n, y in zip(S['loc'], S.temp)], S.index)
S = S.drop_duplicates('k', keep=False).set_index('k')
for c, d in (('to', 'to_c'), ('qo', 'q_o'), ('qu', 'q_u'), ('ml', 'ml_l'), ('mv', 'ml_v'), ('pl', 'pl'), ('pv', 'pv')): D[c] = k.map(S[d])
bad = D.pl.notna() & ((D.pl != D.gh) | (D.pv != D.ga)); print('SBR casados', int(D.pl.notna().sum()), 'marcador distinto', int(bad.sum())); D.loc[bad, ['to', 'qo', 'qu', 'ml', 'mv']] = np.nan
EA = {'NJ': 'NJD', 'SJ': 'SJS', 'TB': 'TBL', 'LA': 'LAK', 'UTAH': 'UTA', 'MON': 'MTL', 'LV': 'VGK', 'CLB': 'CBJ', 'NAS': 'NSH'}; fl = lambda x: np.nan if x in (None, '') else 100. if x == 'EVEN' else float(x)
E = {}
ky = lambda t, h: pd.Timestamp(t).tz_convert('America/New_York').strftime('%Y-%m-%d') + '_' + EA.get(h, h)
for f in sys.argv[4:6]:
    for l in gzip.open(f, 'rt'):
        r = json.loads(l); t = r.get('tot')
        if t: E[ky(r['fecha'], r['eq']['home']['abr'])] = [fl(t['to_c']), fl(t['q_o']), fl(t['q_u']), np.nan, np.nan]
PR = ['Bet365', 'ESPN BET', 'DraftKings', 'Draft Kings']
for l in gzip.open(sys.argv[6], 'rt'):
    r = json.loads(l); o = {x[1]: x[2] for x in r['odds'] if 'Live' not in x[1]}; h = next((c[1:3] for c in r['cab'] if c[0] == 'home'), None)
    p = next((p for p in PR if p in o and (o[p].get('homeTeamOdds') or {}).get('moneyLine')), None)
    if p and h:
        for q in h:
            y = E.get(ky(r['t'], q))
            if y: y[3], y[4] = fl(o[p]['homeTeamOdds']['moneyLine']), fl(o[p]['awayTeamOdds'].get('moneyLine'))
for i, c in enumerate(('to', 'qo', 'qu', 'ml', 'mv')): D[c] = D[c].fillna(k.map(lambda x: E[x][i] if x in E else np.nan))
D.loc[~D.to.between(3, 9), 'to'] = np.nan
for c in ('qo', 'qu'): D[c] = pd.Series(am(D[c].values), D.index).where(lambda x: x.between(1.5, 3))
D['qh'], D['qa'] = am(D.ml.values), am(D.mv.values); D.loc[~(1 / D.qh + 1 / D.qa).between(1, 1.1), ['qh', 'qa']] = np.nan
D.loc[~(1 / D.qo + 1 / D.qu).between(1, 1.12), ['qo', 'qu']] = np.nan
D['z'] = np.where(D.qo.notna(), D.gol - D.to, np.nan); D['uM'], D['uO'] = total(D.z.values, D.qo.values, D.qu.values)
D['uL'] = np.where(D.gh > D.ga, D.qh - 1, -1.) + 0 * D.qh; D['uV'] = np.where(D.ga > D.gh, D.qa - 1, -1.) + 0 * D.qa
D['f'] = np.where(D.temp <= 2013, 1, np.where(D.temp <= 2018, 2, 3)); dia = (D.fecha - pd.Timestamp('2000-01-01')).dt.days.values; temp = D.temp.values
print('partidos', len(D), D.groupby('f')[['z', 'qh']].count().to_dict())
for n, c in (('Menos', 'uM'), ('Más', 'uO'), ('local', 'uL'), ('visitante', 'uV')): print('  base', n, tx(inf(D[c][D.f == 1])), '|', tx(inf(D[c][D.f == 2])))
# porteros
G = pd.read_csv(sys.argv[3]); G['fecha'] = pd.to_datetime(G.fecha); G = G[(G.titular == 1)].sort_values(['fecha', 'gameId']); tot0 = {}; eq = {}; P = {}
for r in G.itertuples():
    u = eq.setdefault(r.equipo, []); s = u[-40:]; P[(r.gameId, r.casa)] = (str(r.playerId), tot0.get(r.playerId, 0), s.count(r.playerId) / len(s) if len(s) >= 40 else np.nan); u.append(r.playerId); tot0[r.playerId] = tot0.get(r.playerId, 0) + 1
for c, q in (('h', 'H'), ('a', 'R')):
    x = [P.get((i, q), (None, np.nan, np.nan)) for i in D.id]; D['pt' + c] = [y[0] for y in x]; D['n' + c] = [y[1] for y in x]; D['s' + c] = [y[2] for y in x]
print('porteros casados', D.pth.notna().mean().round(3))
zz = D.z.clip(-5, 5).values; K = lambda *c: pd.Series(['|'.join(x) for x in zip(*[pd.Series(y).astype(str) for y in c])]); T = D.temp
C = {'pista': D.h, 'pista+temporada': K(D.h, T), 'pista+mes': K(D.h, D.fecha.dt.month), 'visitante temporada': K(D.a, T), 'día de la semana': K(D.fecha.dt.dayofweek)}
gh, ga = np.array([P.get((i, 'H'), (None,))[0] for i in D.id], object), np.array([P.get((i, 'R'), (None,))[0] for i in D.id], object)
def varios(L, vm, KK):
    m = max(map(len, L)); n = len(D); k_ = np.full(n * m, None, object)
    for i, x in enumerate(L): k_[i * m:i * m + len(x)] = x
    p, _ = memo(k_, np.repeat(zz, m), np.repeat(dia, m), vm, KK); return p.reshape(n, m)
import warnings; warnings.simplefilter('ignore')
for vm in (365, 730, 1e9):
    for KK in (10, 40):
        e = f'vm {vm:.0f} K {KK}'
        for c, k_ in C.items():
            if 'temporada' in c and vm != 730: continue
            memorias(f'mem {c} {e}', memo(k_, zz, dia, vm, KK)[0], D.f, D.uM, D.uO, temp)
        p = varios([[x, y] for x, y in zip(gh, ga)], vm, KK)
        memorias(f'mem portero local {e}', p[:, 0], D.f, D.uM, D.uO, temp); memorias(f'mem portero visitante {e}', p[:, 1], D.f, D.uM, D.uO, temp); memorias(f'mem suma porteros {e}', p.sum(1), D.f, D.uM, D.uO, temp)
        memorias(f'mem jueces de línea {e}', np.nanmean(varios(list(D.lins), vm, KK), 1), D.f, D.uM, D.uO, temp)
Rg = lambda n, m, c: fija(n, np.nan_to_num(np.asarray(m, float)).astype(bool), D[c], D.f, temp); ok = D.fecha >= '2009-08-01'
nh, na = pd.Series([P.get((i, 'H'), (0, np.nan, np.nan))[1] for i in D.id]), pd.Series([P.get((i, 'R'), (0, np.nan, np.nan))[1] for i in D.id]); sh, sa = D.sh, D.sa
for q in (0, 3, 10):
    a, b = ok & (nh <= q), ok & (na <= q); Rg(f'portero local ≤{q} titularidades → visitante', a & ~b, 'uV'); Rg(f'portero local ≤{q} → local', a & ~b, 'uL'); Rg(f'portero visitante ≤{q} → local', b & ~a, 'uL'); Rg(f'portero visitante ≤{q} → visitante', b & ~a, 'uV'); Rg(f'algún portero ≤{q} → Más', a | b, 'uO'); Rg(f'algún portero ≤{q} → Menos', a | b, 'uM')
a, b = sh < .1, sa < .1; Rg('tercer portero local → visitante', a & ~b, 'uV'); Rg('tercer portero local → local', a & ~b, 'uL'); Rg('tercer portero visitante → local', b & ~a, 'uL'); Rg('tercer portero visitante → visitante', b & ~a, 'uV'); Rg('tercer portero alguno → Más', a | b, 'uO'); Rg('tercer portero alguno → Menos', a | b, 'uM')
cu = {}; mn = []
for x in D.refs: mn.append(min([cu.get(y, 0) for y in x] or [999])); [cu.__setitem__(y, cu.get(y, 0) + 1) for y in x]
D['r0'] = mn
for q in (20, 60): Rg(f'árbitro principal < {q} partidos → Más', ok & (D.r0 < q), 'uO'); Rg(f'árbitro principal < {q} partidos → Menos', ok & (D.r0 < q), 'uM')
# aire libre y sedes neutrales (fecha, local en la NHL API)
AL = '''2008-01-01 BUF,2009-01-01 CHI,2010-01-01 BOS,2011-01-01 PIT,2011-02-20 CGY,2012-01-02 PHI,2014-01-01 DET,2014-01-25 LAK,2014-01-26 NJD,2014-01-29 NYI,2014-03-01 CHI,2014-03-02 VAN,2015-01-01 WSH,2015-02-21 SJS,2016-01-01 BOS,2016-02-21 MIN,2016-02-27 COL,2016-10-23 WPG,2017-01-01 TOR,2017-01-02 STL,2017-02-25 PIT,2017-12-16 OTT,2018-01-01 BUF,2018-03-03 WSH,2019-01-01 CHI,2019-02-23 PHI,2019-10-26 WPG,2020-01-01 DAL,2020-02-15 COL,2021-02-20 COL,2021-02-21 BOS,2022-01-01 MIN,2022-02-26 NSH,2022-03-13 BUF,2023-01-02 BOS,2023-02-18 CAR,2023-10-29 EDM,2024-01-01 SEA,2024-02-17 NJD,2024-02-18 NYI,2024-12-31 CHI,2025-03-01 CBJ,2026-01-02 FLA,2026-02-01 TBL'''.replace('\n', '').split(',')
k = D.fecha.dt.strftime('%Y-%m-%d') + ' ' + D.h; al = k.isin(AL); print('aire libre casados', int(al.sum()), 'de', len(AL), 'faltan', sorted(set(AL) - set(k)))
Rg('aire libre → Menos', al, 'uM'); Rg('aire libre → Más', al, 'uO'); D[['id', 'fecha', 'h', 'a', 'gh', 'ga', 'to', 'z', 'uM', 'uO', 'uL', 'uV', 'qh', 'qa', 'temp', 'tipo', 'f']].to_pickle(sys.argv[7]); fin('NHL')
