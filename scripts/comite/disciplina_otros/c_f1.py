"""C. F1: sancion de parrilla (sale >=5 puestos detras de su clasificacion). Uso: python3 c_f1.py"""
import sys, os, gzip, json, unicodedata; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ev import *
D0 = '/home/user/ag_datos/ola2_disciplina_otros/'
lim = lambda s: ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if c.isalpha())
d = pd.read_pickle(D0 + 'f1.pkl'); d = d[d.season >= 2012].copy(); d['date'] = pd.to_datetime(d.date)
ALI = {'max_verstappen': 'verstappen', 'jules_bianchi': 'bianchi', 'kevin_magnussen': 'magnussen', 'jolyon_palmer': 'palmer', 'brendon_hartley': 'hartley', 'mick_schumacher': 'schumacher', 'de_vries': 'devries', 'arvid_lindblad': 'lindblad', 'resta': 'diresta', 'jr': 'sainz'}
d['k'] = d.driver_id.map(lambda x: lim(ALI.get(x, x)))
Q = []
for l in gzip.open(D0 + 'motor__espn.jsonl.gz', 'rt'):
    x = json.loads(l)
    if x['lig'] != 'f1': continue
    s = {c['tipo']: c for c in x['c'] if c.get('p')}
    if 'Qual' not in s or 'Race' not in s: continue
    f = pd.Timestamp(s['Race']['f']).tz_localize(None).normalize(); fin = {p[0]: p[1] for p in s['Race']['p']}
    for p in s['Qual']['p']: Q.append(dict(y=x['an'], ev=x['n'], circ=x['circ'], f=f, ini=s['Race']['f'], piloto=p[0], q=p[1], fin=fin.get(p[0]), k=lim(p[0].replace(' Jr.', '').replace(' Jr', '').split(' ', 1)[-1])))
Q = pd.DataFrame(Q); Q['k'] = Q.k.replace({'zhou': 'zhou', 'guanyu': 'zhou', 'guanyuzhou': 'zhou', 'nyckdevries': 'devries'}); Q = Q.drop_duplicates(['ev', 'f', 'k'])
M = []
for (f, ev), g in Q.groupby(['f', 'ev']):
    r = d[(d.date - f).abs().dt.days <= 1]
    M.append(g.merge(r[['k', 'grid', 'position', 'status', 'constructor_id', 'race_name']], on='k', how='left'))
M = pd.concat(M); print('piloto-carrera', len(M), 'con parrilla', M.grid.notna().sum()); print('sin casar', M[M.grid.isna() & (M.y < 2026)].k.value_counts().head(12).to_dict())
n = M.groupby(['f', 'ev']).q.transform('max'); M['gr'] = np.where(M.grid == 0, n + 1, M.grid); M['cae'] = M.gr - M.q; M = M.sort_values('f')
M.to_pickle(D0 + 'f1m.pkl')
M['forma'] = M.groupby('k').q.transform(lambda s: s.shift(1).rolling(5, min_periods=3).mean())
B = M[(M.cae.abs() <= 2) & M.position.notna()]; esp = B.groupby(B.gr.clip(upper=20)).position.mean(); t10 = B.groupby(B.gr.clip(upper=20)).position.apply(lambda s: (s <= 10).mean())
M['ep'] = M.gr.clip(upper=20).map(esp); M['e10'] = M.gr.clip(upper=20).map(t10); M['g'] = M.ep - M.position; M['t10'] = (M.position <= 10) * 1. - M.e10
S = M[(M.cae >= 5) & M.position.notna()]
# facilidad de remontar: cambio medio absoluto entre parrilla y meta de quien acaba, por circuito, con años anteriores
M['mov'] = (M.gr - M.position).abs(); fac = {}
for y in range(2016, 2027): fac[y] = M[(M.y < y) & (M.cae.abs() <= 2) & M.status.astype(str).str.contains('Finished|Lap', na=False)].groupby('circ').mov.mean()
S = S.assign(fac=[fac[y].get(c, np.nan) if y in fac else np.nan for y, c in zip(S.y, S.circ)]); med = {y: v.median() for y, v in fac.items()}
S['facil'] = [np.nan if f != f else float(f > med[y]) for f, y in zip(S.fac, S.y)]
def m(nom, x): print(f'{nom:46s} n{len(x):4d}  puestos ganados sobre lo normal {z(x.g)[1]:+.2f} (z{z(x.g)[2]:+.1f})   top 10: {100*(x.position<=10).mean():.0f}% frente a {100*x.e10.mean():.0f}% normal (z{z(x.t10)[2]:+.1f})')
print('\nEFECTO: sancionado frente a la media de quien sale en ese mismo puesto'); m('todos los sancionados', S); m('clasificó ≤ 10.º', S[S.q <= 10]); m('forma ≤ 8 (5 últimas clasificaciones)', S[S.forma <= 8]); m('forma ≤ 5', S[S.forma <= 5]); m('forma 8-20', S[S.forma > 8])
for a, nm in ((1., 'fácil'), (0., 'difícil')): m(f'forma ≤ 8, circuito {nm}', S[(S.forma <= 8) & (S.facil == a)])
T = S[S.forma <= 8]; print('\npor tramo de salida (forma ≤ 8):'); print(T.assign(tr=pd.cut(T.gr, [0, 10, 15, 25])).groupby('tr', observed=True).agg(n=('g', 'size'), top10=('position', lambda s: (s <= 10).mean()), top6=('position', lambda s: (s <= 6).mean()), podio=('position', lambda s: (s <= 3).mean()), normal10=('e10', 'mean')).round(2).to_string())
print('\nSancionados por circuito:', S.circ.value_counts().head(8).to_dict()); print('por año', S.y.value_counts().sort_index().to_dict())
print(S[S.y >= 2025][['f', 'circ', 'piloto', 'q', 'gr', 'forma', 'position', 'status']].to_string())
