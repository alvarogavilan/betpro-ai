"""A. NCAAF: expulsion por targeting → 1.a mitad del partido siguiente y 2.a mitad de hoy. Uso: python3 a_ncaaf.py"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ev import *
import re
O = '/home/user/ag_datos/'; D0 = O + 'ola2_disciplina_otros/'; f = D0 + 'targ.pkl'
MAL = re.compile(r'overturn|no foul|not targeting|was not confirmed|no targeting|targeting (?:was )?(?:declined|removed)|rescind|picked up|waved', re.I)
if not os.path.exists(f):
    R = []
    for y in range(2013, 2027):
        d = pd.read_parquet(O + f'cfb_espn/{y}.parquet', columns=['game_id', 'half', 'text', 'pos_team_id', 'def_pos_team_id', 'homeTeamId', 'type.text', 'penalty_team_id'])
        d.columns = ['game_id', 'half', 'txt', 'of', 'de', 'loc', 'tipo', 'pen']; print(y, len(d), d.game_id.nunique())
        d = d[d.txt.fillna('').str.contains('target|eject|disqual', case=False)]; d['y'] = y; R.append(d)
    pd.concat(R, ignore_index=True).to_pickle(f)
T = pd.read_pickle(f); T['half'] = T.half.astype(float)
real = T.txt.str.contains(r'penalty|disqual|eject', case=False) & ~T.txt.str.contains(MAL)
sp = T.txt.str.contains(r'kickoff|punt|field goal|kick attempt', case=False)
print('lineas', len(T), 'validas', real.sum(), 'patadas', (real & sp).sum()); T = T[real & ~sp]
of = T.pen.notna() & (T.pen == T.of); print('falta del ataque', of.sum(), 'de la defensa', (T.pen == T.de).sum(), 'sin equipo', T.pen.isna().sum()); T = T[~of]
print(pd.crosstab(T.y, T.half).T.to_string())
c = pd.read_pickle(O + 'cfb/base.pkl'); p = pd.read_pickle(O + 'cfb/primera.pkl'); q = pd.read_pickle(O + 'cfb/descanso.pkl')
c['gid'] = c.gid.astype('int64'); p['game_id'] = p.game_id.astype('int64'); c = c.merge(p[['game_id', 'ph1', 'pa1', 'hn', 'an']].rename(columns=dict(game_id='gid', hn='hnp', an='anp')), on='gid', how='left')
q['gid'] = q.gid.astype('int64'); c = c.merge(q[['gid', 'to2', 'sp2']], on='gid', how='left')
c['tl'] = c.tot; c['hl_'] = c.hl; c['t'] = pd.to_datetime(c.t, utc=True); c = c.sort_values('t').drop_duplicates('gid')
c['p1'] = c.ph1 + c.pa1; c['pts'] = c.ph + c.pa; c['p2'] = c.pts - c.p1
ok = c.tl.notna() & c.hl_.notna() & c.p1.notna(); print('con linea y 1.a mitad', ok.sum(), 'signo de la linea: corr(hl, margen)', round(np.corrcoef(c.hl_[ok], (c.ph - c.pa)[ok])[0, 1], 2))
sg = np.sign(np.corrcoef(c.hl_[ok], (c.ph - c.pa)[ok])[0, 1]); c['m'] = c.hl_ * sg  # margen esperado del local
# esperado 1.a mitad de cada equipo
eh = (c.tl + c.m) / 2; ea = (c.tl - c.m) / 2
A = np.r_[eh[ok], ea[ok]]; Y = np.r_[c.ph1[ok], c.pa1[ok]]; b1, b0 = np.polyfit(A, Y, 1); print(f'puntos 1.a mitad = {b0:.2f} + {b1:.3f}·esperado')
c['rh1'] = c.ph1 - (b0 + b1 * eh); c['ra1'] = c.pa1 - (b0 + b1 * ea); c['rh2'] = (c.ph - c.ph1) - (eh - (b0 + b1 * eh)); c['ra2'] = (c.pa - c.pa1) - (ea - (b0 + b1 * ea))
# suceso por equipo sancionado (defensa)
ho = c.set_index('gid'); T = T[T.game_id.astype('int64').isin(ho.index)].copy(); T['gid'] = T.game_id.astype('int64')
T['eq'] = T.de.astype(float).astype(int).astype(str)
E = {}
for g, h, e in zip(T.gid, T.half, T['eq']): E.setdefault((e, g), [0, 0])[int(h >= 2)] += 1
L = pd.concat([c.assign(eq=c.h, loc=1), c.assign(eq=c.a, loc=0)]).sort_values('t')
L['pg'] = L.groupby(['temp', 'eq']).gid.shift(1); L['pt'] = L.groupby(['temp', 'eq']).t.shift(1); L['dd'] = (L.t - L.pt).dt.days
L['s2'] = [E.get((e, int(g)), [0, 0])[1] if g == g else 0 for e, g in zip(L['eq'], L.pg)]; L['s1'] = [E.get((e, int(g)), [0, 0])[0] if g == g else 0 for e, g in zip(L['eq'], L.pg)]
L['h1'] = [E.get((e, g), [0, 0])[0] for e, g in zip(L['eq'], L.gid)]
L.loc[L.dd > 16, ['s1', 's2']] = 0
r = L['loc'] == 1; L['riv1'] = np.where(r, L.ra1, L.rh1); L['riv2'] = np.where(r, L.ra2, L.rh2); L['pro1'] = np.where(r, L.rh1, L.ra1)
L['mio'] = np.where(r, L.ph - L.pa, L.pa - L.ph); L['mm'] = np.where(r, L.m, -L.m); L['mio2'] = np.where(r, 1, -1) * ((L.ph - L.pa) - (L.ph1 - L.pa1)); L['sg2'] = np.where(r, 1, -1)
L['v'] = L.tl.notna() & L.p1.notna()
def ef(n, x): print(f'{n:44s} n{x.riv1.notna().sum():5d}  rival 1.a {z(x.riv1)[1]:+.2f} (z{z(x.riv1)[2]:+.1f})  rival 2.a {z(x.riv2)[1]:+.2f} (z{z(x.riv2)[2]:+.1f})  propio 1.a {z(x.pro1)[1]:+.2f} (z{z(x.pro1)[2]:+.1f})')
V = L[L.v]; S = V[(V.s2 > 0) & (V.temp <= 2025)]
print('\nEFECTO: puntos menos lo esperado por la linea'); ef('todos los partidos', V); ef('sancionado (targeting en 2.a, 2013-25)', S); ef('  dos o mas sancionados', S[S.s2 > 1])
for a, b in ((2013, 2017), (2018, 2020), (2021, 2025)): ef(f'  {a}-{b}', S[S.temp.between(a, b)])
ef('placebo: targeting en 1.a mitad', V[(V.s1 > 0) & (V.s2 == 0) & (V.temp <= 2025)]); ef('placebo: 2026 (regla nueva)', V[(V.s2 > 0) & (V.temp == 2026)])
C = [('2013-07-01', '2018-07-01'), ('2018-07-01', '2021-07-01'), ('2021-07-01', '2026-07-01')]; C2 = [('2013-07-01', '2017-07-01'), ('2017-07-01', '2020-07-01'), ('2020-07-01', '2023-07-01')]
print('\nAPUESTAS'); U = S.drop_duplicates('gid')
qo = U.dqo.fillna(U.qo).fillna(1.909)
fase('A1 Más del total', gan(ou(U.pts, U.tl), qo), U.t, C)
fase('A2 hándicap contra el sancionado', gan(ou(-S.mio, -S.mm), 1.909), S.t, C)
x = U[U.to2.notna()]; fase('A3 Menos en 2.a mitad (línea SBR)', gan(ou(x.p2, x.to2, False), 1.909), x.t, C2)
ok2 = c.sp2.notna() & c.p1.notna(); s2 = np.sign(np.corrcoef(c.sp2[ok2], ((c.ph - c.pa) - (c.ph1 - c.pa1))[ok2])[0, 1]); print('signo hándicap 2.a', s2)
x = S[S.sp2.notna()]; fase('A4 hándicap 2.a a favor del sancionado', gan(ou(x.mio2, x.sp2 * s2 * x.sg2), 1.909), x.t, C2)
H = V[(V.h1 > 0)]; x = H[H.to2.notna()].drop_duplicates('gid'); fase('A5 expulsado hoy en 1.a → Más 2.a', gan(ou(x.p2, x.to2), 1.909), x.t, C2)
x = H[H.sp2.notna()]; fase('A6 expulsado hoy en 1.a → 2.a contra él', gan(ou(-x.mio2, -x.sp2 * s2 * x.sg2), 1.909), x.t, C2)
l1 = np.floor(2 * b0 + b1 * U.tl) + .5; fase('A7 Más 1.a mitad (línea ESTIMADA)', gan(ou(U.p1, l1), 1.909), U.t, C)
w = V.drop_duplicates('gid'); print('control A7, todos los partidos 2013-25: Más', z(gan(ou(w.p1, np.floor(2 * b0 + b1 * w.tl) + .5), 1.909)))
V.to_pickle(D0 + 'targ_v.pkl')
