"""Familia K: derivados de fútbol en Kalshi con ask real de la vela previa (sí: ask; no: 1−bid) + comisión 0,07·p(1−p)."""
import sys, os, gzip, json, re, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import base; from base import medir, informe
pd.set_option('display.width', 220); pd.set_option('display.max_rows', 500)
R = []
for l in gzip.open(sys.argv[1], 'rt'):
    m = json.loads(l); st = m['series_title'] or ''
    if m.get('sport') != 'futbol' or re.search(r'eSoccer|FIBA|EuroLeague|Basket|Hockey|Rugby', st, re.I) or m['result'] not in ('yes', 'no') or not m.get('pre'): continue
    p = m['pre']; R.append((m['ticker'], m['event_ticker'], m['series'], st, m['tipo'], m['title'], m.get('floor_strike'), m['start'], p.get('bid'), p.get('ask'), p.get('vol_hasta'), m['start'] - p['ts'], m['result'] == 'yes', m['start_src']))
d = pd.DataFrame(R, columns='t ev serie st tipo title linea start bid ask vh dt gana src'.split()); d['par'] = d.ev.str.split('-').str[-1]
def cl(s, t):
    s = s.upper(); half = '1H ' if '1H' in s or '1ST' in t else ('2H ' if '2H' in s or '2ND' in t else '')
    for a, b in (('CORNER', 'córners'), ('BTTS', 'ambos'), ('TEAMTOTAL', 'total_equipo'), ('TOTAL', 'total'), ('SPREAD', 'spread'), ('SCORE', 'marcador'), ('FTTS', 'primero'), ('FIRSTGOAL', '1er goleador'), ('GOAL', 'goleador'), ('AST', 'asist'), ('SOA', 'gol o asist'), ('GAME', '1X2'), ('ADVANCE', 'clasifica')):
        if a in s: return half + b
    return half + ('ganador' if half else 'otro')
d['mt'] = [cl(a, b.upper()) for a, b in zip(d.serie, d.st)]
print(len(d), d.par.nunique(), pd.to_datetime(d.start, unit='s').describe()); print(d.src.value_counts().to_dict(), d.dt.describe().round().to_dict())
# el 98 % de los precios previos del run son de oct-dic 2026: cortes 50-25-25 por fecha, cambiados tras una 1.ª pasada con los originales (ver RESULTADO.md)
base.T1, base.T2 = np.quantile(d.drop_duplicates('par').start, [.5, .75]); print('cortes', pd.to_datetime([base.T1, base.T2], unit='s'))
d['f'] = np.where(d.start < base.T1, 'E', np.where(d.start < base.T2, 'L', 'C')); F = []; dd = []
for lado, c, g in (('Sí', d.ask, d.gana), ('No', 1 - d.bid, ~d.gana)):
    y = d.assign(p=c, gana=g.astype(float)); y = y[(y.p > .02) & (y.p < .985) & (y.ask - y.bid <= .12)]
    y['coste'] = y.p + .07 * y.p * (1 - y.p); y['pl'] = y.gana / y.coste - 1; y['tr'] = pd.cut(y.p, [0, .2, .4, .6, .8, 1]).astype(str); y['lado'] = lado; dd.append(y)
    y['lin'] = y.linea.astype(str)
    for mt, g_ in y.groupby('mt'):
        F.append(dict(mt=mt, lado=lado, tr='*', **medir(g_)))
        for tr, h in g_.groupby('tr'): F.append(dict(mt=mt, lado=lado, tr=tr, **medir(h)))
        if mt in ('total', '1H total', '2H total', 'córners', 'total_equipo', '1H marcador', 'marcador'):
            for tr, h in g_.groupby('lin'):
                if h.par.nunique() > 200: F.append(dict(mt=mt, lado=lado, tr='L' + tr, **medir(h)))
pd.concat(dd).to_pickle(sys.argv[2] + '/K.pkl'); r = informe(F, 'K Kalshi'); r.to_csv(sys.argv[2] + '/K.csv', index=False)
print(r[r.tr == '*'].drop(columns=['nC', 'roiC', 'zC', 'pasa', 'aprueba']).round(3).to_string()); print(r[r.pasa].drop(columns=['nC', 'roiC', 'zC', 'aprueba']).round(3).to_string())
