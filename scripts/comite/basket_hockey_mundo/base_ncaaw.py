"""Tabla NCAAB femenino con las mismas columnas que base_ncaab.py (ESPN + cuotas core de casas). Uso: python3 base_ncaaw.py <dir> <salida.pkl>"""
import sys, gzip, json, glob, datetime as dt, collections
from zoneinfo import ZoneInfo
import pandas as pd, numpy as np
DD, OUT = sys.argv[1:3]; ET = ZoneInfo('America/New_York'); MALAS = ('accuscore', 'teamrankings', 'numberfire', 'consensus')


def num(x):
    try: v = float(x); return None if v != v else v
    except Exception: return None


def am(x):
    v = num(x); return None if not v or abs(v) < 100 else 1 + (v / 100 if v > 0 else 100 / -v)


def core(L):
    for it in L:
        n = (it['prov'] or '').lower()
        if 'live' in n or n in MALAS: continue
        c, o, h, a = it.get('close') or {}, it.get('open') or {}, it['h'], it['a']
        to = num(c.get('total')) or num(it['ou']); sp = num((h.get('close') or {}).get('pointSpread')); sp = num(it['sp']) if sp is None else sp
        if to is None or sp is None or not 80 <= to <= 200 or abs(sp) > 60: continue
        if h.get('favorite') and sp > 0 or a.get('favorite') and sp < 0: continue
        hq = lambda t: am((t.get('close') or {}).get('spread')) or am(t.get('spreadOdds'))
        return to, sp, am(c.get('over')) or am(it['oo']), am(c.get('under')) or am(it['uo']), hq(h), hq(a), am(h.get('moneyLine')), am(a.get('moneyLine')), num(o.get('total')), num((h.get('open') or {}).get('pointSpread')), it['prov']
    return (None,) * 11


R = []; V = set()
for f in sorted(glob.glob(f'{DD}/espn_womens-college-basketball_*.jsonl.gz')):
    for l in gzip.open(f, 'rt'):
        r = json.loads(l); h, a = r['eq']['home'], r['eq']['away']; ph, pa = num(h['pts']), num(a['pts'])
        if r['id'] in V or not ph or not pa: continue
        V.add(r['id']); t = dt.datetime.strptime(r['fecha'], '%Y-%m-%dT%H:%MZ').replace(tzinfo=dt.timezone.utc)
        R.append((r['id'], t, t.astimezone(ET).date(), h['id'], a['id'], h['nom'], a['nom'], ph, pa, len(h['lin']), None, bool(r['neutral']), bool(r['conf']), r['tipo'], None, r['sede']) + core(r['core']))
D = pd.DataFrame(R, columns='id t fecha h a hn an ph pa nper m1 neu conf tipo est sede to sp qo qu qh qa mh ma too spo casa'.split())
for c in 'to sp qo qu qh qa mh ma too spo'.split(): D[c] = pd.to_numeric(D[c])
D['fuente'] = np.where(D.to.notna(), 'espn', '')
for c in ('qo', 'qu', 'qh', 'qa'): D[c] = D[c].fillna(1.87)
D = D.sort_values('t').reset_index(drop=True); D['temp'] = [f.year if f.month >= 8 else f.year - 1 for f in D.fecha]
L = D[D.fuente != '']; print(pd.crosstab(D.temp, D.fuente).to_string()); print('residuo total', round((L.ph + L.pa - L.to).mean(), 2), round((L.ph + L.pa - L.to).std(), 2), 'hándicap', round((L.ph - L.pa + L.sp).mean(), 2), round((L.ph - L.pa + L.sp).std(), 2)); print(L.groupby(['temp', 'casa']).size().to_string())
D.to_pickle(OUT)
