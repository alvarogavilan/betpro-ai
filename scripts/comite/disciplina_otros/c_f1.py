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
M = pd.concat(M, ignore_index=True)
# parrilla de 2026 (carreras que faltan) de la tabla de clasificacion de Wikipedia
import re
W = json.load(open(D0 + 'wiki/f1.json')); FE = {}
for t, w in W.items():
    if not t.startswith('2026'): continue
    sec = re.split(r'=+ *(?:Main race )?[Rr]ace classification *=+', w); m_ = re.search(r'=+ *(?:Main q|Q)ualifying classification *=+(.*?)\n\|\}', w, re.S); r_ = re.search(r'\n\|\}', sec[-1]) if len(sec) > 1 else None
    if not r_: print('sin tablas', t); continue
    cab = {}
    for fila in sec[-1][:r_.start()].split('\n|-'):
        n_ = re.search(r'\[\[(?:[^\]|]*\|)?([^\]|]+)\]\]', fila); c_ = [x.strip() for x in fila.strip().split('\n|')]
        if n_ and len(c_) >= 7: v = re.sub(r"'''|<ref.*", '', c_[6].split('|')[-1]); num = re.match(r'\s*(\d+)', v); cab[lim(n_[1].replace(' Jr.', '').split(' ', 1)[-1])] = int(num[1]) if num else (0 if 'PL' in fila or 'Pit' in fila else np.nan)
    fe_ = re.search(r'\|\s*[Dd]ate\s*=\s*([^\n]+)', w); FE[t] = (fe_[1] if fe_ else '', cab)
E26 = M[M.y == 2026].drop_duplicates('ev').set_index('f').ev
for t, (fx, cab) in FE.items():
    cl = t[5:].replace(' Grand Prix', ''); i_ = M.index[(M.y == 2026) & M.ev.str.contains(cl, regex=False)]
    if not len(i_): print('sin carrera', t); continue
    M.loc[i_, 'gw'] = M.loc[i_, 'k'].map(cab)
x_ = M[(M.y == 2026)]; print('2026: filas', len(x_), 'parrilla wiki', x_.gw.notna().sum(), 'coincide con la otra fuente', ((x_.gw == x_.grid) | x_.grid.isna() | x_.gw.isna()).mean().round(3))
M['grid'] = M.grid.fillna(M.gw); M['position'] = M.position.fillna(M.fin); print('piloto-carrera', len(M), 'con parrilla', M.grid.notna().sum()); print('sin casar', M[M.grid.isna() & (M.y < 2026)].k.value_counts().head(12).to_dict())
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

# ---- C. mercado: Kalshi, compra real (ultima vela horaria cerrada antes de la salida menos 10 min, no mas vieja de 12 h)
S = S[S.y >= 2025]; K = {}
for l in gzip.open(D0 + 'motor__kalshi.jsonl.gz', 'rt'):
    j = json.loads(l)
    if j['serie'] in ('KXF1TOP10', 'KXF1TOP5', 'KXF1RACEPODIUM'): K.setdefault((j['serie'], lim(j['yes_sub_title'].replace(' Jr.', '').replace('Andrea ', '').split(' ', 1)[-1])), []).append((pd.Timestamp(j['close_time']).timestamp(), j))
def cot(ser, k, ini):
    t0 = pd.Timestamp(ini).timestamp()
    for c, j in K.get((ser, k), []):
        if 0 < c - t0 < 2 * 86400:
            v = [x for x in j['v'] if x[0] <= t0 - 600 and x[0] > t0 - 43200]
            return (v[-1][1], v[-1][2], j['result'] == 'yes') if v else None
com = lambda p: .07 * p * (1 - p); B = []
for r in M[(M.y >= 2025)].itertuples():
    s_ = r.cae >= 5 and (r.q <= 10 or r.forma <= 10); 
    for ser in ('KXF1TOP10', 'KXF1TOP5', 'KXF1RACEPODIUM'):
        c = cot(ser, r.k, r.ini)
        if c and c[1] and 0 < c[1] < .97: p = c[1]; B.append((ser[4:], s_, r.f, r.piloto, r.circ, r.q, r.gr, r.position, c[0], p, c[2], (c[2] - p - com(p)) / (p + com(p)), ((1 - c[2]) - (1 - c[0]) - com(c[0])) / (1 - c[0] + com(c[0])) if c[0] and c[0] > .03 else np.nan))
B = pd.DataFrame(B, columns='mercado sanc f piloto circ q gr pos bid ask si gs gn'.split())
print('\nMERCADO Kalshi 2025-26 (compra real, comision incluida)'); 
for (m_, s_), x in B.groupby(['mercado', 'sanc']): a = z(x.gs); c = z(x.gn); print(f'{m_:12s} {"SANCIONADO" if s_ else "resto":10s} n{a[0]:4d} precio {x.ask.mean():.2f} sale {x.si.mean():.2f}  «Sí» {100*a[1]:+.1f}% (z{a[2]:+.2f})  «No» n{c[0]} {100*c[1]:+.1f}% (z{c[2]:+.2f})')
X = B[B.sanc]; X = X.assign(f=X.f.dt.date.astype(str)); print(X.drop(columns=['gn']).to_string(float_format='%.2f')); a = z(X.gs); print('familia «Sí» completa', a, '| por carrera-piloto', z(X.groupby(['f', 'piloto']).gs.mean())); 
y = X[pd.to_datetime(X.f).dt.year == 2026]; print('2026, 50 EUR a cada «Sí»:', len(y), 'apuestas', int(y.si.sum()), 'aciertos', round(50 * y.gs.sum()), 'EUR; por mercado', y.groupby('mercado').gs.agg(lambda s: round(50 * s.sum())).to_dict())
falt = [(str(r.f.date()), r.piloto) for r in M[(M.y == 2026) & (M.cae >= 5) & ((M.q <= 10) | (M.forma <= 10))].itertuples() if cot('KXF1TOP10', r.k, r.ini) is None]; print('sancionados de 2026 sin precio de top 10:', falt)
X.to_csv('f1_apuestas.csv', index=False)
fd = {(str(a.date()), b): c for a, b, c in zip(S.f, S.piloto, S.facil)}; N = B[B.sanc]; N = N[[fd.get((str(pd.Timestamp(a).date()), b)) == 0 for a, b in zip(N.f, N.piloto)]]
print('C3 «No» en circuito difícil:', z(N.gn), N[['piloto', 'circ']].drop_duplicates().values.tolist())
P = X[(X.mercado == 'RACEPODIUM') & (X.f >= '2026')]; print('podio 2026 sin el mejor acierto (Piastri a 0,04):', round(50 * (P.gs.sum() - P.gs.max())), 'EUR')
