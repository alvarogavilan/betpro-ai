"""Bloque L: noticia de lesión en el parte oficial (hora impresa en el PDF) y compra N minutos después. Uso: python3 noticias.py <dir>
Suceso: en el parte de la hora h un jugador de ≥15/≥20 pts de media pasa a «Out» (antes otro estado o no aparecía) o pasa a jugar (de «Questionable/Doubtful» a «Available/Probable» o desaparece)."""
import sys
import numpy as np, pandas as pd
from comun import Bloque, fase, ganancia
from cotiza import Kalshi, Poly
from jugadores import norm
S = sys.argv[1]; F = pd.read_parquet(S + '/jf.parquet').drop_duplicates(['id', 'j']); F['T'] = F.t.astype('datetime64[ns, UTC]').astype('int64') // 10**9
L = pd.read_parquet(S + '/les.parquet'); L['nn'] = (L.nom + ' ' + L.ape).map(norm); L['fecha'] = pd.to_datetime(L.fg, format='%m/%d/%Y').dt.strftime('%Y-%m-%d'); L['s'] = L.ts.dt.tz_convert('UTC').astype('datetime64[ns, UTC]').astype('int64') // 10**9
C = np.sort(L.s.unique()); E = []
RS = pd.read_parquet(S + '/rs.parquet').merge(F.drop_duplicates('id')[['id', 'fecha', 'T', 'hid']], on='id'); Z = RS[(RS.l_pts >= 15) & (RS.d_ult <= 21)]; X = Z.merge(L[['nn', 'fecha', 's', 'est']], on=['nn', 'fecha'], how='left').dropna(subset=['s'])
for (g, j), d in X.sort_values('s').groupby(['id', 'j']):
    r = d.iloc[0]; T = int(r['T']); ps = C[(C >= T - 9 * 3600) & (C <= T - 600)]
    if len(ps) < 3: continue
    st = dict(zip(d.s.astype(int), d.est)); a = [st.get(int(x), '') for x in ps]
    for k in range(1, len(ps)):
        if ps[k] - ps[k - 1] > 4500: continue
        if a[k] == 'Out' and a[k - 1] != 'Out': E.append((g, j, 'baja', a[k - 1] or 'sin aviso', int(ps[k]))); break
    for k in range(1, len(ps)):
        if ps[k] - ps[k - 1] <= 4500 and a[k - 1] in ('Questionable', 'Doubtful') and a[k] in ('Available', 'Probable', ''): E.append((g, j, 'alta', a[k - 1], int(ps[k]))); break
E = pd.DataFrame(E, columns='id j que de s'.split()).merge(Z[['id', 'j', 'nn', 'eq', 'hid', 'l_pts', 'fecha', 'T']], on=['id', 'j'])
E = E.sort_values('s'); E['et'] = fase(E.fecha, 'mercado'); E['h'] = (E['T'] - E.s) / 3600; print('sucesos', E.groupby(['que', 'de', 'et']).size().unstack(fill_value=0).to_string())
G = pd.read_parquet(S + '/g.parquet').set_index('id'); km = pd.read_parquet(S + '/km.parquet'); km = km[(km.s == 'GAME') & km.id.notna()]; km['id'] = km.id.astype(int)
INV = {'GS': 'GSW', 'NY': 'NYK', 'SA': 'SAS', 'NO': 'NOP', 'UTAH': 'UTA', 'WSH': 'WAS'}; km['eqk'] = km.ticker.str.rsplit('-', n=1).str[1]; KT = {(i, e): t for i, e, t in zip(km.id, km.eqk, km.tid)}
pk = pd.read_parquet(S + '/pmk.parquet'); pk = pk[(pk.mt == 'moneyline') & (pk.ah >= 0)].sort_values('v').drop_duplicates('gid', keep='last').set_index('gid')
KA, PA = Kalshi(S, km.tid.unique()), Poly(S, pk.id.unique())
def poly_ml(g, home, t0, t1):
    if g not in pk.index: return np.nan
    return PA.compra(pk.id[g], 0 if pk.ah[g] == home else 1, t0, t1)
def kal_ml(g, home, t):
    e = G.h[g] if home else G.a[g]; return KT.get((g, INV.get(e, e)))
# ---- velocidad de la reacción (solo ENTRENO y ELEGIR): precio del equipo del ausente
u = E[(E.et < 2) & (E.que == 'baja') & (E.l_pts >= 20)]; tab = {}
for dt in (-60, -30, -15, -5, 0, 2, 5, 10, 20, 40):
    v = []
    for r in u.itertuples():
        a = [KA.cot(kal_ml(r.id, r.eq == r.hid, 0) or -1, r.s + x * 60) for x in (-90, dt)]; v.append(np.mean(a[1]) - np.mean(a[0]))
    tab[dt] = (round(100 * np.nanmean(v), 2), int(np.isfinite(v).sum()))
print('Kalshi: cambio medio (¢) del precio del equipo que pierde a un jugador ≥20 pts, contra 90 min antes del parte:', tab)
B = Bloque('L · noticia de lesión (parte oficial)'); REG = []
for casa in 'kp':
    for que in ('baja', 'alta'):
        for u in (15, 20):
            for hmin, hn in ((0, 'cualquier hora'), (-1.5, 'última hora y media')):
                for lat in (2, 10):
                    d = E[(E.que == que) & (E.l_pts >= u)]; d = d[d.h <= 1.5] if hmin else d; d = d.drop_duplicates('id')
                    for lado in ('contra', 'favor'):
                        y = []
                        for r in d.itertuples():
                            esloc = r.eq == r.hid; foco = int(esloc if lado == 'favor' else not esloc); t0 = r.s + lat * 60; w = float((G.ph[r.id] > G.pa[r.id]) == bool(foco))
                            p = KA.cot(kal_ml(r.id, foco, 0) or -1, t0)[1] if casa == 'k' else poly_ml(r.id, foco, t0, t0 + 600)
                            y.append(ganancia(p, w, casa) if p == p and .03 <= p <= .97 else np.nan)
                        if u == 20 and hmin and lado == ('contra' if que == 'baja' else 'favor'): REG += [('ganador', casa, lat, i, e, z) for i, e, z in zip(d.id, d.et, y)]
                        B.var(f'L ganador ({"Kalshi" if casa == "k" else "Polymarket"})', f'{que} ≥{u} pts, {hn}, +{lat} min → a {lado} de su equipo', y, d.id, d.et)
# ---- props de puntos/asistencias/rebotes de los compañeros
from cotiza import props_kalshi, props_poly
for casa, fn in (('k', props_kalshi), ('p', props_poly)):
    X = fn(S, F); X = X[X.id.isin(E.id) & X.c.isin(['pts', 'reb', 'ast', 'tpm'])]; PR = Kalshi(S, X.tid.unique()) if casa == 'k' else Poly(S, X.mid.unique())
    X = X[['id', 'j', 'c', 'x', 'y', 'tid'] if casa == 'k' else ['id', 'j', 'c', 'x', 'ra', 'rb', 'mid']].merge(F[['id', 'j', 'eq', 'e_min', 'tit_r']], on=['id', 'j']); por = {k: d for k, d in X.groupby(['id', 'eq'])}
    for que in ('baja', 'alta'):
        for lat in (2, 10):
            R = []
            for r in E[(E.que == que) & (E.l_pts >= 20)].drop_duplicates(['id', 'eq']).itertuples():
                d = por.get((r.id, r.eq)); t0 = r.s + lat * 60
                if d is None: continue
                for q in d[d.j != r.j].itertuples():
                    if casa == 'k':
                        b, a = PR.cot(q.tid, t0)
                        if not (a - b <= .12): continue
                        pm, pn, gm = a, 1 - b, q.y
                    else: pm, pn, gm = PR.compra(q.mid, 0, t0, t0 + 1200), PR.compra(q.mid, 1, t0, t0 + 1200), q.ra
                    R.append((r.id, q.j, q.c, abs((pm if pm == pm else 1 - pn) - .5), ganancia(pm, gm, casa) if .03 <= pm <= .97 else np.nan, ganancia(pn, 1 - gm, casa) if .03 <= pn <= .97 else np.nan, r.et))
            R = pd.DataFrame(R, columns='id j c d m n et'.split()).sort_values('d').drop_duplicates(['id', 'j', 'c'])
            for c in ('pts', 'reb', 'ast', 'tpm'):
                for l, ln in (('m', 'Más'), ('n', 'Menos')): q = R[R.c == c]; B.var(f'L compañeros ({"Kalshi" if casa == "k" else "Polymarket"})', f'{que} ≥20 pts, +{lat} min, {c} de los compañeros → {ln}', q[l], q.id, q.et)
# ---- total del partido, línea más cercana a 0,5 en ese momento
k2 = pd.read_parquet(S + '/km.parquet'); k2 = k2[(k2.s == 'TOTAL') & k2.id.isin(E.id) & k2.y.isin([0, 1])]; K2 = Kalshi(S, k2.tid.unique()); k2 = {int(i): d for i, d in k2.groupby('id')}
p2 = pd.read_parquet(S + '/pmk.parquet'); p2 = p2[(p2.mt == 'totals') & (p2.a == 'Over') & p2.gid.isin(E.id)]; P2 = Poly(S, p2.id.unique()); p2 = {i: d for i, d in p2.groupby('gid')}
for casa in 'kp':
    for que in ('baja', 'alta'):
        for lat in (2, 10):
            R = []
            for r in E[(E.que == que) & (E.l_pts >= 20)].drop_duplicates('id').itertuples():
                d = (k2 if casa == 'k' else p2).get(r.id); t0 = r.s + lat * 60; c = []
                if d is None: continue
                for q in d.itertuples():
                    if casa == 'k':
                        b, a = K2.cot(q.tid, t0)
                        if a - b <= .06: c.append((abs((a + b) / 2 - .5), a, 1 - b, q.y))
                    else:
                        a, b = P2.compra(q.id, 0, t0, t0 + 1200), P2.compra(q.id, 1, t0, t0 + 1200)
                        if a == a or b == b: c.append((abs((a if a == a else 1 - b) - .5), a, b, q.ra))
                if c: x = min(c, key=lambda z: z[0]); R.append((r.id, r.et, ganancia(x[1], x[3], casa), ganancia(x[2], 1 - x[3], casa)))
            R = pd.DataFrame(R, columns='id et m n'.split())
            for l, ln in (('m', 'Más'), ('n', 'Menos')): B.var(f'L total ({"Kalshi" if casa == "k" else "Polymarket"})', f'{que} ≥20 pts, +{lat} min → {ln}', R[l], R.id, R.et)
# ---- hándicap principal
k3 = pd.read_parquet(S + '/km.parquet'); k3 = k3[(k3.s == 'SPREAD') & k3.id.isin(E.id) & k3.y.isin([0, 1])]; K3 = Kalshi(S, k3.tid.unique()); k3['e_'] = k3.ticker.str.rsplit('-', n=1).str[1].str.extract(r'^([A-Z]+)')[0]
k3['ah'] = [int(e == INV.get(G.h[int(i)], G.h[int(i)])) for e, i in zip(k3.e_, k3.id)]; k3 = {int(i): d for i, d in k3.groupby('id')}
p3 = pd.read_parquet(S + '/pmk.parquet'); p3 = p3[(p3.mt == 'spreads') & (p3.ah >= 0) & p3.gid.isin(E.id)]; P3 = Poly(S, p3.id.unique()); p3 = {i: d for i, d in p3.groupby('gid')}
for casa in 'kp':
    for que in ('baja', 'alta'):
        for hn, hm in (('cualquier hora', 99), ('última hora y media', 1.5)):
            for lat in (2, 10):
                R = []
                for r in E[(E.que == que) & (E.l_pts >= 20) & (E.h <= hm)].drop_duplicates('id').itertuples():
                    d = (k3 if casa == 'k' else p3).get(r.id); t0 = r.s + lat * 60; c = []
                    if d is None: continue
                    for q in d.itertuples():
                        if casa == 'k':
                            b, a = K3.cot(q.tid, t0)
                            if a - b <= .06: c.append((abs((a + b) / 2 - .5), a, 1 - b, q.y, q.ah))
                        else:
                            a, b = P3.compra(q.id, 0, t0, t0 + 1200), P3.compra(q.id, 1, t0, t0 + 1200)
                            if a == a or b == b: c.append((abs((a if a == a else 1 - b) - .5), a, b, q.ra, q.ah))
                    if c:
                        x = min(c, key=lambda z: z[0]); f = ganancia(x[1], x[3], casa), ganancia(x[2], 1 - x[3], casa)
                        if x[4] != int(r.eq == r.hid): f = f[::-1]                      # f[0] = a favor del equipo del protagonista
                        R.append((r.id, r.et) + f)
                R = pd.DataFrame(R, columns='id et m n'.split())
                if hm < 9: REG += [('hándicap', casa, lat, i, e, z) for i, e, z in zip(R.id, R.et, R['n' if que == 'baja' else 'm'])]
                for l, ln in (('m', 'a favor de su equipo'), ('n', 'en contra')): B.var(f'L hándicap ({"Kalshi" if casa == "k" else "Polymarket"})', f'{que} ≥20 pts, {hn}, +{lat} min → {ln}', R[l], R.id, R.et)
# ---- las dos juntas: ir con la noticia (añadida con ENTRENO+ELEGIR vistos en Polymarket, antes de mirar ningún CIEGO y antes de tener Kalshi)
REG = pd.DataFrame(REG, columns='mk casa lat id et y'.split()).drop_duplicates(['mk', 'casa', 'lat', 'id'])
for (mk, casa, lat), d in REG.groupby(['mk', 'casa', 'lat']): B.var('L ir con la noticia (≥20 pts, última hora y media)', f'{mk}, {"Kalshi" if casa == "k" else "Polymarket"}, +{lat} min', d.y, d.id, d.et)
B.resumen()
