"""Ideas 7 y 10. Uso: nhl.py <nhl.pkl> <arbitros.jsonl.gz> <nieve_pabellon.csv.gz>"""
import sys, os, json, gzip; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__))]
from comun import *
D = pd.read_pickle(sys.argv[1]); D['fecha'] = pd.to_datetime(D.fecha); D = D.sort_values(['fecha', 'id']).reset_index(drop=True); rf = {}
for l in gzip.open(sys.argv[2], 'rt'): r = json.loads(l); rf[r['gameId']] = r.get('refs') or []
d = (D.fecha - pd.Timestamp('2000-01-01')).dt.days.values; H = {}; ay, c4 = np.full(len(D), np.nan), np.full(len(D), np.nan); i = 0
while i < len(D):
    j = i
    while j < len(D) and d[j] == d[i]: j += 1
    for k in range(i, j):
        x = rf.get(D.id[k], [])
        if len(x) == 2: ay[k] = sum(d[i] - 1 in H.get(q, ()) for q in x); c4[k] = max(sum(y in H.get(q, ()) for y in range(d[i] - 3, d[i])) for q in x) + 1
    for k in range(i, j): [H.setdefault(q, set()).add(d[i]) for q in rf.get(D.id[k], [])]
    i = j
D['ay'], D['c4'] = ay, c4; print(len(D), 'árbitros', D.ay.value_counts().to_dict(), D.c4.value_counts().to_dict())
lados(10, 'un principal pitó ayer', D.ay >= 1, D, TOT); lados(10, 'los dos pitaron ayer', D.ay == 2, D, TOT); lados(10, 'alguno con ≥ 3 en 4 días', D.c4 >= 3, D, TOT)
# pista NHL → estación: sede de baloncesto en la misma ciudad (sedes.json del estudio de nieve)
CIU = {'ANA': 'Anaheim|Irvine|Long Beach|Fullerton', 'LAK': 'Los Angeles|Inglewood', 'SJS': 'San Jose|Santa Clara', 'VGK': 'Las Vegas|Paradise', 'ARI': 'Phoenix|Tempe|Glendale', 'PHX': 'Phoenix|Tempe|Glendale', 'UTA': 'Salt Lake City', 'COL': 'Denver', 'DAL': 'Dallas', 'NSH': 'Nashville', 'TBL': 'Tampa', 'FLA': 'Sunrise|Miami|Coral Gables|Fort Lauderdale', 'CAR': 'Raleigh', 'ATL': 'Atlanta', 'WSH': 'Washington', 'PHI': 'Philadelphia', 'PIT': 'Pittsburgh', 'NJD': 'Newark', 'NYR': 'New York', 'NYI': 'Uniondale|Hempstead|Brooklyn', 'BOS': 'Boston', 'BUF': 'Buffalo', 'DET': 'Detroit', 'CHI': 'Chicago', 'STL': 'St. Louis|Saint Louis', 'CBJ': 'Columbus', 'MIN': 'Saint Paul|St. Paul|Minneapolis', 'TOR': 'Toronto', 'SEA': 'Seattle'}
S = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'basket_pistas', 'sedes.json'))); N = pd.read_csv(sys.argv[3], dtype={'sede': str}); con = N[N.tmin.notna()].groupby('sede').size(); M = {}
for q, p in CIU.items():
    x = [s[0] for s in S if s[1] in p.split('|') and s[0] in con.index and not (q == 'CBJ' and s[2] != 'OH')]
    if x: M[q] = max(x, key=lambda y: con[y])
print('pistas con estación', len(M), 'faltan', sorted(set(CIU) - set(M))); N = N[N.sede.isin(set(M.values()))]; T = {(a, b): (x, y) for a, b, x, y in zip(N.sede, N.fecha, N.tmin, N.prcp)}
ky = (D.fecha - pd.Timedelta(days=1)).dt.strftime('%Y%m%d').astype(int); v = [T.get((M.get(h), k), (np.nan, np.nan)) for h, k in zip(D.h, ky)]; D['tm'], D['ll'] = [x[0] for x in v], [x[1] for x in v]
print('con tiempo', D.tm.notna().mean().round(3)); 
for q in (12, 16): lados(7, f'mínima de ayer ≥ {q} °C', D.tm >= q, D, TOT)
lados(7, 'mínima de ayer ≥ 16 °C y lluvia ≥ 1 mm', (D.tm >= 16) & (D.ll >= 1), D, TOT); fin('NHL')
