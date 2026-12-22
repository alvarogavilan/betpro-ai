"""Tabla de series de esports de Polymarket (anteriores a CORTE) con mercados y precios previos reales. Deja esports.pkl."""
import re, collections
import numpy as np, pandas as pd
from comun import *
JU = {'counter-strike': 'cs2', 'dota-2': 'dota2', 'league-of-legends': 'lol', 'valorant': 'val', 'rainbow-six-siege': 'r6', 'honor-of-kings': 'hok', 'mobile-legends-bang-bang': 'mlbb', 'overwatch': 'ow', 'starcraft-2': 'sc2', 'call-of-duty': 'cod', 'rocket-league': 'rl'}
LAN = re.compile(r'major|\biem\b|blast (open|rivals|world final|premier)|esl pro league|esl one|\bpgl\b|esports world cup|\bewc\b|fissure|starladder|starseries|\blan\b|the international|masters (toronto|santiago|london|bangkok)|\bvct\b|valorant champions|\blck\b|\blpl\b|\blec\b|\blcs\b|\bworlds\b|world championship|mid-season|first stand|six invitational', re.I)
NOLAN = re.compile(r'qualif|open|challengers? league|academy|\bcl\b|online|regional|cup #', re.I)
F = []
for e in catalogo('es'):
    if e['serie'] not in JU: continue
    ml = [m for m in e['m'] if m['mt'] == 'moneyline' and re.search(r'\(BO\d\)', str(m['q']))] or [m for m in e['m'] if m['mt'] == 'moneyline' and 'win 2-0' not in str(m['q'])]
    bo = re.search(r'\(BO(\d)\)', e['t'])
    if len(ml) < 1 or not bo: continue
    m = max(ml, key=lambda x: x['v']); a, b = m['lados']
    if a in ('Yes', 'No', 'Over'): continue
    r = dict(ev=e['ev'], j=JU[e['serie']], bo=int(bo[1]), t=e['t'], tor=e['t'].split(' - ', 1)[1] if ' - ' in e['t'] else '', ini=m['gi'] or e['ini'], a=a, b=b, na=nn(a), nb=nn(b), y=m['res'][0], ml=m['id'], vol=m['v'])
    for x in e['m']:
        q = str(x['q']); k = re.search(r'(Map|Game) (\d) Winner', q)
        if x['mt'] == 'child_moneyline' and k and set(x['lados']) == {a, b}: s = x['lados'][0] == a; r[f'm{k[2]}'] = x['id']; r[f's{k[2]}'] = 0 if s else 1; r[f'y{k[2]}'] = x['res'][0] if s else x['res'][1]   # s = lado de a
        if x['mt'] == 'totals' and x['l']: r[f'ou{x["l"]}'] = x['id']; r[f'ro{x["l"]}'] = x['res'][0]
        if x['mt'] == 'map_handicap' and x['l'] in (-1.5, -2.5) and set(x['lados']) <= {a, b}: s = 'a' if x['lados'][0] == a else 'b'; r[f'h{s}{-x["l"]}'] = x['id']; r[f'rh{s}{-x["l"]}'] = x['res'][0]
    F.append(r)
D = pd.DataFrame(F).sort_values(['ini', 'ev']).drop_duplicates(['j', 'ini', 'na', 'nb']).reset_index(drop=True)
D['lan'] = [bool(LAN.search(t) and not NOLAN.search(t)) for t in D.tor]
O = Ops(); T = D.ini.values - 60
for n, h in (('', 6 * 3600),):
    D['pa'], D['ta'] = O.antes(D.ml.values, 0, T, T - h); D['pb'], D['tb'] = O.antes(D.ml.values, 1, T, T - h)
D['p0'] = np.where(D.pa.notna() & D.pb.notna(), (D.pa + 1 - D.pb) / 2, np.where(D.pa.notna(), D.pa - .01, 1 - D.pb + .01))
# partidos previos del mismo día por equipo (hora programada; se exige ≥ 45 min por mapa mínimo)
ult = collections.defaultdict(list); o = []
for r in D.itertuples():
    x = {}
    for s, k in (('a', (r.j, r.na)), ('b', (r.j, r.nb))):
        h = [z for z in ult[k] if r.ini - 12 * 3600 < z[0] <= r.ini - 2700]; x['hoy' + s] = len(h); x['des' + s] = (r.ini - h[-1][0]) / 3600 if h else 99.; x['d7' + s] = sum(z[0] > r.ini - 7 * 86400 for z in ult[k]); x['tot' + s] = len(ult[k])
    o.append(x); ult[(r.j, r.na)].append((r.ini,)); ult[(r.j, r.nb)].append((r.ini,))
D = pd.concat([D, pd.DataFrame(o)], axis=1)
def fin_mapa(mid, desde, hasta):
    """instante y lado ganador: primera operación comprable de un lado a ≥0,97 con las 3 siguientes de ese lado también ≥0,95 (sin mirar la resolución)"""
    best = (np.inf, -1)
    for s in (0, 1):
        t, p = O.serie(int(mid), s); k = np.where((t > desde) & (t < hasta) & (p >= .97))[0]
        for i in k[:200]:
            z = p[i:i + 4]
            if len(z) >= 3 and z.min() >= .95 and t[i] < best[0]: best = (t[i], s); break
    return best
fin = np.full((len(D), 4), np.nan); gan = np.full((len(D), 4), np.nan)
for i, r in enumerate(D.itertuples()):
    des = r.ini + 600
    for k in range(1, 5):
        mid = getattr(r, f'm{k}', np.nan)
        if not np.isfinite(mid): break
        t, s = fin_mapa(mid, des, r.ini + 10 * 3600)
        if s < 0: break
        fin[i, k - 1] = t; gan[i, k - 1] = 1. if s == getattr(r, f's{k}') else 0.; des = t + 900
for k in range(4):
    D[f'f{k + 1}'] = fin[:, k]; D[f'g{k + 1}'] = gan[:, k]; m = D[f'f{k + 1}'].notna() & D[f'y{k + 1}'].isin([0, 1]); print(f'mapa {k + 1}: detectado {m.sum()}, coincide con la resolución {(D[f"g{k + 1}"] == D[f"y{k + 1}"])[m].mean():.4f}')
D.to_pickle(f'{DAT}/esports.pkl'); print(len(D), D.groupby('j').agg(n=('ev', 'size'), con_precio=('p0', 'count'), f1=('f1', 'count'), lan=('lan', 'mean')))
