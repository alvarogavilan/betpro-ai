"""Confirmación independiente de «3.er enfrentamiento / torneo de conferencia → Menos» con totales reales de Polymarket y Kalshi en 2026.
Uso: python3 torneo_mercados.py <ncaab.pkl> <ncaaw.pkl> <poly.pkl> <dir kalshi>. Hipótesis y lado fijados con las cuotas de casa ANTES de mirar esto."""
import sys, os, re, pickle, gzip, json, collections, calendar, datetime, unicodedata, io, contextlib
AQ = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, AQ)
import numpy as np, pandas as pd
from motor import est
from protocolo import coste_poly, coste_kalshi
def nz(s): return set(re.sub(r'\W+', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower().replace('state', 'st')).split())
CAL = {}
for g, f in (('ncaam', sys.argv[1]), ('ncaaw', sys.argv[2])):
    D = pd.read_pickle(f); D = D[D.temp == D.temp.max() - (D.temp.max() == 2026)]; h = collections.Counter(); dia = collections.defaultdict(list)
    for r in D.itertuples():
        k = frozenset((r.h, r.a)); fe = pd.Timestamp(r.fecha).date(); dia[fe].append((nz(r.hn), nz(r.an), h[k], bool(r.neu), r.tipo, (r.ph or 0) + (r.pa or 0))); h[k] += 1
    CAL[g] = dia; print(g, 'calendario ESPN', len(D), min(dia), max(dia))
def busca(g, gi, noms, tot=None):
    d = (datetime.datetime.fromtimestamp(gi, datetime.timezone.utc) - datetime.timedelta(hours=5)).date(); A = [nz(n) for n in noms]; mej = None
    for x in CAL[g].get(d, []):
        for a, b in ((x[0], x[1]), (x[1], x[0])):
            if A[0] <= a and A[1] <= b:
                p = len(a - A[0]) + len(b - A[1])
                if mej is None or p < mej[0]: mej = (p, x)
    return mej and mej[1]
LN = []; C = collections.Counter(); ev = collections.defaultdict(list)
for m in pickle.load(open(sys.argv[3], 'rb')):
    if m['g'] in CAL and 'total' in str(m['mt']) and not re.search('first|half|team', str(m['mt'])) and m['gi'] and m['l'] is not None and m['res'] and m['res'][0] is not None: ev[(m['g'], m['ev'])].append(m)
for (g, e), x in ev.items():
    v = [(abs(((m['p']['cierre'][0] or (0, None))[1] or 1 - m['p']['cierre'][1][1]) - .5), i) for i, m in enumerate(x) if any(m['p']['cierre'])]
    if not v: C['poly sin precio'] += 1; continue
    m = x[min(v)[1]]
    if min(v)[0] > .2: continue
    n = [s.strip() for s in re.split(r'\s+vs\.?\s+', re.sub(r'\(W\)|:.*', '', m['t']))]; z = busca(g, m['gi'], n) if len(n) == 2 else None
    if not z: C[g + ' poly sin casar'] += 1; continue
    a, b = m['p']['cierre']; LN.append((g, 'Polymarket', z, m['gi'], m['res'][0] / coste_poly(a[1]) - 1 if a else np.nan, m['res'][1] / coste_poly(b[1]) - 1 if b else np.nan))
src = open(os.path.join(AQ, 'descarga.py')).read(); ns = {}; exec('import re, time, calendar\n' + src[src.index('def ts(s)'):src.index('RX = re.compile')], ns); ts = ns['ts']
tit = {}
for r in map(json.loads, gzip.open(f'{sys.argv[4]}/kalshi_KXNCAAWBGAME.jsonl.gz', 'rt')): tit[r['event_ticker'].split('-', 1)[1]] = r['title']
ev = collections.defaultdict(list)
for m in map(json.loads, gzip.open(f'{sys.argv[4]}/kalshi_KXNCAAWBTOTAL.jsonl.gz', 'rt')):
    if m['result'] in ('yes', 'no') and m['tr']: ev[m['event_ticker'].split('-', 1)[1]].append(m)
for e, x in ev.items():
    n = [s.strip() for s in re.split(r'\s+(?:vs\.?|at)\s+', re.sub(r'\bWinner\?|\(W\)|\?|:.*', '', tit.get(e, '')))]; mej = None
    for m in x:
        gi = ts(m['expected_expiration_time']) - 10800; Y = N = None
        for t, y, q, s in m['tr']:
            d = gi - ts(t); y = float(y)
            if 600 <= d <= 21600 and 0 < y < 1:
                if s == 'yes' and (Y is None or d <= Y[0]): Y = (d, y)
                if s == 'no' and (N is None or d <= N[0]): N = (d, 1 - y)
        if Y or N:
            p = Y[1] if Y else 1 - N[1]
            if mej is None or abs(p - .5) < mej[0]: mej = (abs(p - .5), m, gi, Y, N)
    if not mej or mej[0] > .2: continue
    z = busca('ncaaw', mej[2], n) if len(n) == 2 else None
    if not z: C['ncaaw kalshi sin casar'] += 1; continue
    w = mej[1]['result'] == 'yes'; Y, N = mej[3:]; LN.append(('ncaaw', 'Kalshi', z, mej[2], w / coste_kalshi(Y[1]) - 1 if Y else np.nan, (not w) / coste_kalshi(N[1]) - 1 if N else np.nan))
print(dict(C)); mes = lambda t: datetime.datetime.fromtimestamp(t, datetime.timezone.utc).month
for g in CAL:
    for fu in ('Polymarket', 'Kalshi'):
        X = [x for x in LN if x[0] == g and x[1] == fu]
        for n_, c in (('todos', lambda x: True), ('3.er enfrentamiento', lambda x: x[2][2] >= 2), ('3.er enfr. neutral marzo', lambda x: x[2][2] >= 2 and x[2][3] and mes(x[3]) == 3), ('marzo, 1.º o 2.º enfr.', lambda x: x[2][2] < 2 and mes(x[3]) == 3)):
            y = [x for x in X if c(x)]; f = lambda v: '{1:+.1f}% n{0} z{2:+.2f}'.format(*est(v[~np.isnan(v)])) if np.sum(~np.isnan(v)) > 1 else 'n0'
            print(f'{g} {fu:10s} {n_:26s} partidos {len(y):4d} · menos {f(np.array([x[5] for x in y]))} · más {f(np.array([x[4] for x in y]))}')
