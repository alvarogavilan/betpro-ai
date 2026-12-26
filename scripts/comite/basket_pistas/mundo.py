# Familia K. Uso: python3 mundo.py <kalshi_totales*.jsonl.gz>…
import sys, gzip, json, re, collections, calendar, time, numpy as np, pandas as pd
from datetime import datetime; from zoneinfo import ZoneInfo
from motor import *
MES = dict(JAN=1, FEB=2, MAR=3, APR=4, MAY=5, JUN=6, JUL=7, AUG=8, SEP=9, OCT=10, NOV=11, DEC=12)
ts = lambda s: calendar.timegm(time.strptime(s[:19], '%Y-%m-%dT%H:%M:%S'))
def ini(e, m):
    r = re.search(r'-(\d\d)([A-Z]{3})(\d\d)([012]\d[0-5]\d)', e)
    if r: return int(datetime(2000 + int(r[1]), MES[r[2]], int(r[3]), int(r[4][:2]), int(r[4][2:]), tzinfo=ZoneInfo('America/New_York')).timestamp())
    x = m.get('expected_expiration_time') or m.get('occurrence_datetime'); return ts(x) - 3 * 3600 if x else None
E = collections.defaultdict(list); com = lambda x: x + .07 * x * (1 - x)
for f in sys.argv[1:]:
    for l in gzip.open(f, 'rt'):
        m = json.loads(l)
        if m['result'] not in ('yes', 'no') or m.get('floor_strike') is None: continue
        g = ini(m['event_ticker'], m)
        if not g: continue
        Y = No = None
        for t, y, q, s in m['tr']:
            d = g - ts(t); y = float(y)
            if not 600 <= d <= 6 * 3600 or not 0 < y < 1: continue
            if s == 'yes' and (Y is None or d <= Y[0]): Y = (d, y)
            if s == 'no' and (No is None or d <= No[0]): No = (d, 1 - y)
        if not Y and not No: continue
        p = ((Y[1] if Y else 1 - No[1]) + (1 - No[1] if No else Y[1])) / 2
        try: pts = float(m['expiration_value'])
        except Exception: continue
        E[m['event_ticker']].append(dict(serie=m['serie'], g=g, to=float(m['floor_strike']), p=p, pts=pts, yes=Y and Y[1], no=No and No[1], e=m['event_ticker'], w=m['result'] == 'yes'))
R = []; MAL = []
for e, L in E.items():
    b = min(L, key=lambda o: abs(o['p'] - .5))
    # precio de compra fuera de 0,30-0,70 con centro cerca de 0,50 = operación vieja o ya en juego: ese lado no se usa
    if abs(b['p'] - .5) <= .12:
        for q in ('yes', 'no'):
            if b[q] and not .3 <= b[q] <= .7: MAL.append((b['e'], q, b[q], b['p'])); b[q] = None
        if b['yes'] or b['no']: R.append(b)
print('compras descartadas por precio incoherente', len(MAL), MAL[:4]); D = pd.DataFrame(R).sort_values('g').reset_index(drop=True); D['fecha'] = pd.to_datetime(D.g, unit='s').dt.normalize(); D['dia'] = (D.fecha - pd.Timestamp('2000-01-01')).dt.days
eq = D.e.str.extract(r'-\d\d[A-Z]{3}\d\d(?:\d{4})?([A-Z0-9]+)$')[0]; D['a'], D['b'] = eq.str[:3], eq.str[3:]  # tres letras + resto
D['temp'] = D.fecha.dt.strftime('%m'); D['z'] = (D.pts - (D.to + (D.p - .5) * 40)).clip(-45, 45)   # línea justa ≈ línea + (precio − 0,5) · 40 puntos
ok = (D.pts > D.to) == D.w; print('partidos', len(D), D.serie.value_counts().to_dict(), 'marcador coherente', ok.mean().round(3)); D = D[ok].reset_index(drop=True)
yn = pd.to_numeric(D.no, errors='coerce'); yy = pd.to_numeric(D.yes, errors='coerce'); D['uM'] = np.where(~D.w, 1, 0) / com(yn) - 1; D['uO'] = np.where(D.w, 1, 0) / com(yy) - 1
c = D.g.quantile([.4, .7]).tolist(); D['f'] = np.where(D.g < c[0], 1, np.where(D.g < c[1], 2, 3)); print('fases', D.f.value_counts().to_dict(), 'z medio (1 y 2)', D.z[D.f < 3].mean().round(2), 'desv', D.z.std().round(1))
for u in ('uM', 'uO'): fila('Mundo: todos', D, np.ones(len(D), bool), u, siempre=True)
k = lambda s: (D.serie + '|' + s).tolist(); L2 = [x for p in zip(k(D.a), k(D.b)) for x in p]; m = memo(L2, np.repeat(D.dia.values, 2), np.repeat(D.z.values, 2), 1e9, 3); tot = m[::2] + m[1::2]; cor = lambda p: np.corrcoef(p[~np.isnan(p) & (D.f < 3)], D.z[~np.isnan(p) & (D.f < 3)])[0, 1].round(3)
def dos(n, p):
    p = np.asarray(p, float); c = {x: np.nanquantile(p[(D.f == max(1, x - 1)).values & ~np.isnan(p)], [.2, .8]) for x in (1, 2, 3)}; print(n, 'corr', cor(p)); fila(f'{n} [bajo 20%]', D, lambda x: p <= c[x][0], 'uM', siempre=True); fila(f'{n} [alto 20%]', D, lambda x: p >= c[x][1], 'uO', siempre=True)
dos('Mundo: memoria de los dos equipos', tot); dos('Mundo: local', memo(k(D.a), D.dia, D.z, 1e9, 3)); dos('Mundo: visitante', memo(k(D.b), D.dia, D.z, 1e9, 3))
dos('Mundo: nivel reciente de la liga', memo(D.serie.tolist(), D.dia, D.z, 7, 5)); print(D[D.f < 3].groupby('serie').agg(n=('z', 'size'), z=('z', 'mean'), M=('uM', 'mean'), O=('uO', 'mean')).round(2).to_string()); fin()
