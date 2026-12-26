# Ligas de verano, NBL y JJ. OO. Uso: python3 ligas.py <dir basketmenor> <salida: imprime>
import sys, os, glob, gzip, json, numpy as np, pandas as pd
from motor import *
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'base.py')).read(); pass
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sobrerreaccion')); import datos as SB
g = dict(num=SB.num, np=np); exec(src[src.index('dec = '):src.index('def carga')], g); linea, dec, amer = g['linea'], g['dec'], g['amer']
R = []
for f in glob.glob(sys.argv[1] + '/*.gz'):
    for l in gzip.open(f, 'rt'):
        r = json.loads(l); e = r['eq']; pr = [i for i in r['core'] if not any(x in str((i.get('provider') or {}).get('name')).lower() for x in g['FUERA'] + ('betegy', 'titan', 'holland'))]; r['core'] = pr
        if 'home' not in e or 'away' not in e: continue
        d = dict(id=r['id'], liga=r['liga'], t=pd.Timestamp(r['fecha']), h=e['home']['id'], a=e['away']['id'], hn=e['home']['nom'], an=e['away']['nom'], ph=SB.num(e['home']['pts']), pa=SB.num(e['away']['pts']), nper=len(e['home']['lin']), nom=r['sede']['nom'] or '', nota=r['nota'])
        d.update(linea(r)); it = next((i for i in pr if i.get('overUnder')), {}); d['cierre'] = bool(it.get('close')); d['mh'] = dec(SB.num((it.get('homeTeamOdds') or {}).get('moneyLine'))); d['ma'] = dec(SB.num((it.get('awayTeamOdds') or {}).get('moneyLine')))
        d['mho'] = dec(amer(((it.get('homeTeamOdds') or {}).get('open') or {}).get('moneyLine'))); d['mao'] = dec(amer(((it.get('awayTeamOdds') or {}).get('open') or {}).get('moneyLine'))); R.append(d)
D = pd.DataFrame(R).drop_duplicates('id'); D['t'] = pd.to_datetime(D.t, utc=True); D['fecha'] = D.t.dt.tz_convert('America/Los_Angeles').dt.tz_localize(None).dt.normalize(); D['pts'] = D.ph + D.pa; D['temp'] = D.fecha.dt.year
D = D.sort_values('t').reset_index(drop=True)
for c in ('qo', 'qu', 'qh', 'qa'): D[c] = D[c].where(D[c].between(1.7, 2.2), 1.909)
def lados(n, X, s, **k):
    for u in ('uM', 'uO'): fila(n, X, np.asarray(s, bool), u, siempre=True, nmin=20, **k)
V = D[D.liga.str.contains('summer')].reset_index(drop=True); V['edi'] = V.temp
c = {}; pj, b2 = [], []
for r in V.itertuples(): q = [c.get((r.temp, e), (0, None)) for e in (r.h, r.a)]; pj.append(min(x[0] for x in q)); b2.append(sum(x[1] is not None and (r.fecha - x[1]).days == 1 for x in q)); [c.__setitem__((r.temp, e), (x[0] + 1, r.fecha)) for e, x in zip((r.h, r.a), q)]
V['pj'], V['b2'] = pj, b2; lv = V.liga == 'nba-summer-las-vegas'; ini = V[lv].groupby('temp').fecha.min(); V['kd'] = [(f - ini[y]).days if x and y in ini else np.nan for f, y, x in zip(V.fecha, V.temp, lv)]; V['hl'] = V.t.dt.tz_convert('America/Los_Angeles').dt.hour
V = V[V.to.between(120, 230) & (V.pts > 90)].reset_index(drop=True); cu = V.t.quantile([.4, .7]).tolist(); V['f'] = np.where(V.t < cu[0], 1, np.where(V.t < cu[1], 2, 3)); V = apuestas(V)
print('== Ligas de verano', len(V), V.groupby('temp').size().to_dict(), 'fases', V.f.value_counts().to_dict(), 'puntos − línea medio (1 y 2)', round(V.z[V.f < 3].mean(), 2), 'desv', round(V.z.std(), 1), 'movimiento medio', round((V.to - V.too)[V.f < 3].mean(), 2))
lados('Verano: todos', V, np.ones(len(V)))
for q in (1, 2, 3, 4): lados(f'Verano Las Vegas primeros {q} días', V, V.kd < q)
lados('Verano: estreno de alguno', V, V.pj == 0); lados('Verano: ninguno estrena', V, V.pj > 0); lados('Verano: los dos con ≥3 partidos', V, V.pj >= 3); lados('Verano: alguno jugó ayer', V, V.b2 >= 1); lados('Verano: los dos jugaron ayer', V, V.b2 == 2)
lados('Verano: pista principal', V, V.nom == 'Thomas & Mack Center'); lados('Verano: pista pequeña', V, V.nom == 'The Pavilion'); lados('Verano: ≥19 h', V, V.hl >= 19); lados('Verano: antes de las 15 h', V, V.hl < 15)
mv = (V.to - V.too).values; lados('Verano: línea sube ≥2', V, mv >= 2); lados('Verano: línea baja ≥2', V, mv <= -2)
print('\n== NBL'); L = D[(D.liga == 'nbl')].reset_index(drop=True); m = L.mh.notna() & L.ma.notna(); X = L[m].copy(); print(len(L), 'con dinero', len(X), 'con cierre', X.cierre.sum(), X.groupby('temp').size().to_dict(), 'margen', round((1 / X.mh + 1 / X.ma).mean() - 1, 3))
X['pf'] = (1 / X.mh) / (1 / X.mh + 1 / X.ma); X['gana'] = (X.ph > X.pa)
def dog(x, h, a): fav = x[h] < x[a]; q = np.where(fav, x[a], x[h]); return pd.Series(np.where(fav ^ x.gana, q - 1, -1.), x.index), q
u, q = dog(X, 'mh', 'ma'); X['ud'] = u; print('  sospecha de directo: calibración del favorito', X.assign(b=pd.cut(np.maximum(X.pf, 1 - X.pf), [.5, .6, .7, .8, .9, 1]), w=np.where(X.pf > .5, X.gana, ~X.gana), p=np.maximum(X.pf, 1 - X.pf)).groupby('b').agg(n=('w', 'size'), p=('p', 'mean'), w=('w', 'mean')).round(3).to_string().replace('\n', '\n   '))
s = X.t < '2025-09-01'; print('  CONFIRMACIÓN no favorito, antes de oct-2025, última cuota:', tx(inf(X.ud[s])), X[s].groupby('temp').ud.mean().round(2).to_dict()); N[0] += 1
Y = X[X.mho.notna() & X.mao.notna()].copy(); Y['uo'], _ = dog(Y, 'mho', 'mao'); print('  informativo a la cuota de apertura:', tx(inf(Y.uo[Y.t < '2025-09-01'])))
L = L[L.to.between(130, 230) & (L.pts > 90)].reset_index(drop=True); cu = L.t.quantile([.4, .7]).tolist(); L['f'] = np.where(L.t < cu[0], 1, np.where(L.t < cu[1], 2, 3)); L = apuestas(L); print('  totales', len(L), 'desv', round(L.z.std(), 1)); lados('NBL todos', L, np.ones(len(L)))
cola('NBL local', L, memo(L.h.astype(str), L.dia, L.z), siempre=True, nmin=20); cola('NBL visitante', L, memo(L.a.astype(str), L.dia, L.z), siempre=True, nmin=20); cola('NBL pista', L, memo(L.nom.where(L.nom != ''), L.dia, L.z), siempre=True, nmin=20)
O = apuestas(D[D.liga.str.contains('olymp') & D.to.notna()].reset_index(drop=True)); print('\n== JJ. OO. (36, solo se mira)', tx(inf(O.uM)))
fin()
X['ax'] = X.ph - X.pa + X.sp; fav = X.mh < X.ma; X['uhd'] = np.where(X.sp.isna(), np.nan, np.where(np.where(fav, -X.ax, X.ax) > 0, np.where(fav, X.qa, X.qh) - 1, np.where(X.ax == 0, 0, -1)))
print('\nNBL, solo para entender la causa (no cuenta para aprobar): no favorito al hándicap', tx(inf(X.uhd)), '| no favorito en casa', tx(inf(X.ud[~fav])), '| fuera', tx(inf(X.ud[fav])), '| cuota < 2,75', tx(inf(X.ud[q < 2.75])), '| ≥ 2,75', tx(inf(X.ud[q >= 2.75])))
v = np.sort(X.ud.values)[::-1]; print('sin las 3 mejores', round(100 * v[3:].mean(), 1), '%', '| cuota 3 % peor', round(100 * (np.where(X.ud > 0, (X.ud + 1) * .97 - 1, -1)).mean(), 1), '%')
