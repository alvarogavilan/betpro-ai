"""Viento CFL y rugby: ¿el viento/lluvia bajan el marcador y lo descuenta mal la línea de total?

1) EFECTO FÍSICO (sin apuestas), por liga: total real − total esperado (medias móviles de 10 partidos de cada equipo,
   puntos a favor y en contra) frente al viento/rachas/lluvia/temperatura de Open-Meteo en la sede (hora de inicio y dos
   siguientes). Control: estadios con techo (BC Place y Rogers Centre en CFL; Principality, La Défense Arena).
2) MERCADO (solo CFL, única liga con línea de total gratuita y legal): ESPN core 2022 (Caesars, cuota real del menos),
   Polymarket 2026 (operaciones reales del «Menos» antes del inicio) y Kalshi 2026 (operaciones reales del «No» a
   «más de x», comisión incluida). Una apuesta por partido. ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 % por fecha; en el CIEGO
   el tiempo es el PREVISTO (previsiones archivadas de Open-Meteo), como se apostaría.
3) ¿Mueve el mercado la línea con el viento? (línea − esperado) frente al viento previsto, comparado con el efecto físico.
Uso: python3 -I analisis.py <dir_datos>
"""
import sys, os, json, gzip, math, collections, datetime as dt
import numpy as np, pandas as pd

D = sys.argv[1]
P = pd.read_csv(f'{D}/partidos.csv.gz', low_memory=False)
P = P[P.ko.astype(str).str.len() >= 16].copy()
P['ko'] = pd.to_datetime(P.ko.astype(str).str[:16], format='%Y-%m-%dT%H:%M', errors='coerce')
P = P[P.ko.notna()].sort_values('ko').reset_index(drop=True)
P['total'] = P.gl + P.gv
for k in ('viento', 'racha', 'lluvia', 'temp', 'lluvia_previa'):
    P[k] = pd.to_numeric(P[f'{k}_real'], errors='coerce')
    P[f'{k}_x'] = pd.to_numeric(P[f'{k}_prev'], errors='coerce').where(pd.to_numeric(P[f'{k}_prev'], errors='coerce').notna(), P[k])
P['techo'] = pd.to_numeric(P.techo, errors='coerce')
LIGAS = ['cfl', 'premiership', 'top14', 'urc', 'seis_naciones', 'champions_cup']
print('=' * 110)
print('VIENTO CFL Y RUGBY · partidos por liga:', dict(collections.Counter(P.liga)))
print('con tiempo real:', {k: int(v) for k, v in P[P.viento.notna()].liga.value_counts().items()}, '· con previsto (2022+):', {k: int(v) for k, v in P[pd.to_numeric(P.viento_prev, errors="coerce").notna()].liga.value_counts().items()})
print('techo:', {k: int(v) for k, v in P[P.techo == 1].groupby('liga').size().items()})
print('años:', {lg: f'{g.ko.min():%Y}-{g.ko.max():%Y}' for lg, g in P.groupby('liga')})

def esperado(df, n=10):
    hist = collections.defaultdict(lambda: collections.deque(maxlen=n)); out = []
    for r in df.itertuples():
        a, b = hist[r.local], hist[r.visit]
        if len(a) >= 5 and len(b) >= 5:
            pf_a = np.mean([x[0] for x in a]); pa_a = np.mean([x[1] for x in a]); pf_b = np.mean([x[0] for x in b]); pa_b = np.mean([x[1] for x in b])
            out.append((pf_a + pa_b) / 2 + (pf_b + pa_a) / 2)
        else: out.append(np.nan)
        hist[r.local].append((r.gl, r.gv)); hist[r.visit].append((r.gv, r.gl))
    return out
P['esperado'] = np.nan
for lg, g in P.groupby('liga'): P.loc[g.index, 'esperado'] = esperado(g)
P['resid'] = P.total - P.esperado

def ols(y, X):
    X = np.column_stack([np.ones(len(y))] + X); b, *_ = np.linalg.lstsq(X, y, rcond=None)
    e = y - X @ b; s2 = e @ e / (len(y) - X.shape[1]); se = np.sqrt(np.diag(s2 * np.linalg.pinv(X.T @ X)))
    return b, se

print('\n' + '=' * 110 + '\n1) EFECTO FÍSICO: puntos totales reales − esperados (medias móviles), por tramo de tiempo')
RES = {}
for lg in LIGAS + ['rugby_union_todo']:
    d = P[(P.liga.isin(LIGAS[1:]) if lg == 'rugby_union_todo' else P.liga == lg) & P.resid.notna() & P.viento.notna() & P.lluvia.notna() & P.temp.notna()]
    for techo in (0, 1):
        q = d[(d.techo == 1) if techo else (d.techo != 1)]
        if len(q) < 40: continue
        print(f'\n[{lg.upper()}] {"ESTADIO CON TECHO (control)" if techo else "aire libre"}: n {len(q)}, total medio {q.total.mean():.1f}, desv. típica del residuo {q.resid.std():.1f}')
        b, se = ols(q.resid.values, [q.viento.values, q.lluvia.values, q.temp.values])
        print(f'   regresión residuo ~ viento + lluvia + temp: viento {b[1]:+.2f} pts/mph (z {b[1]/se[1]:+.1f}) · lluvia {b[2]:+.2f} pts/mm (z {b[2]/se[2]:+.1f}) · temp {b[3]:+.2f} pts/°C (z {b[3]/se[3]:+.1f})')
        if not techo: RES[lg] = (len(q), q.total.mean(), b[1], b[1] / se[1], b[2], b[2] / se[2])
        for nom, col, cortes in (('viento mph', 'viento', [0, 8, 12, 16, 20, 99]), ('rachas mph', 'racha', [0, 20, 25, 30, 35, 999]),
                                 ('lluvia mm (3 h)', 'lluvia', [-1, 0.0001, 1, 3, 6, 999]), ('temp °C', 'temp', [-50, 0, 5, 10, 15, 20, 99])):
            c = pd.cut(q[col], cortes, right=False)
            t = q.groupby(c, observed=True).resid.agg(['size', 'mean', 'std'])
            print(f'   {nom:16s} ' + ' | '.join(f'{str(i)}: n{int(r["size"])} {r["mean"]:+.1f} (±{1.96 * (r["std"] if r["size"] > 1 else 0) / math.sqrt(max(r["size"], 1)):.1f})' for i, r in t.iterrows()))

print('\n' + '=' * 110 + '\n1b) Tamaño del efecto en el TOTAL que la línea debería descontar (aire libre, tiempo previsto si hay)')
for lg in LIGAS + ['rugby_union_todo']:
    q = P[(P.liga.isin(LIGAS[1:]) if lg == 'rugby_union_todo' else P.liga == lg) & (P.techo != 1) & P.resid.notna() & P.viento_x.notna()]
    if len(q) < 100: continue
    base = q.resid.mean(); sd = q.resid.std()
    for nom, m in (('viento ≥12 mph', q.viento_x >= 12), ('viento ≥15 mph', q.viento_x >= 15), ('viento ≥20 mph', q.viento_x >= 20),
                   ('rachas ≥30 mph', q.racha_x >= 30), ('lluvia ≥1 mm', q.lluvia_x >= 1), ('lluvia ≥3 mm', q.lluvia_x >= 3),
                   ('viento ≥15 o lluvia ≥1', (q.viento_x >= 15) | (q.lluvia_x >= 1)), ('viento ≥15 y lluvia ≥1', (q.viento_x >= 15) & (q.lluvia_x >= 1))):
        s = q.resid[m]
        if len(s) < 15: continue
        print(f'   [{lg}] {nom:26s} n{len(s):5d} ({100*len(s)/len(q):4.1f} %) residuo {s.mean() - base:+.1f} pts (z {(s.mean() - base) / (sd / math.sqrt(len(s))):+.1f}) · total medio {q.total[m].mean():.1f} vs {q.total.mean():.1f}')

# ------------------------------------------------------------------ 2) mercado CFL
print('\n' + '=' * 110 + '\n2) MERCADO CFL: «Menos» del total con precio real')
import urllib.request
C = P[P.liga == 'cfl'].copy()
def clave_eq(n):
    n = (n or '').lower()
    for k, v in (('sask', 'SSK'), ('winnipeg', 'WPG'), ('hamilton', 'HAM'), ('toronto', 'TOR'), ('ottawa', 'OTT'), ('montr', 'MTL'),
                 ('edmonton', 'EDM'), ('calgary', 'CGY'), ('b.c', 'BC'), ('bc ', 'BC'), ('british', 'BC'), ('lions', 'BC')):
        if k in n: return v
    return None
C['k_l'] = C.local.map(clave_eq); C['k_v'] = C.visit.map(clave_eq)
SEDE = {'SSK': (50.4508, -104.6339, 0), 'WPG': (49.8078, -97.1433, 0), 'HAM': (43.2524, -79.8300, 0), 'TOR': (43.6332, -79.4186, 0),
        'BC': (49.2768, -123.1120, 1), 'EDM': (53.5596, -113.4760, 0), 'CGY': (51.0703, -114.1213, 0), 'OTT': (45.3983, -75.6838, 0),
        'MTL': (45.5100, -73.5810, 0)}
GREY = {'2026-11-15': 'WPG', '2025-11-16': 'WPG', '2022-11-20': 'SSK'}   # sede de la Grey Cup (campo neutral)
_cache = {}
def tiempo(lat, lon, ko):
    """Viento/rachas/lluvia/temp (inicio y dos horas siguientes) real (ERA5) y previsto (previsiones archivadas) de Open-Meteo."""
    out = {}
    for fuente, base in (('', 'https://archive-api.open-meteo.com/v1/archive'), ('_x', 'https://historical-forecast-api.open-meteo.com/v1/forecast')):
        d = ko.strftime('%Y-%m-%d'); d1 = (ko + pd.Timedelta(days=1)).strftime('%Y-%m-%d')
        u = f'{base}?latitude={lat}&longitude={lon}&start_date={d}&end_date={d1}&hourly=wind_speed_10m,wind_gusts_10m,precipitation,temperature_2m&wind_speed_unit=mph&timezone=GMT'
        j = _cache.get(u)
        if j is None:
            try: j = json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'research-client'}), timeout=60).read())
            except Exception: j = {}
            _cache[u] = j
        h = j.get('hourly') or {}
        idx = {t[:13]: i for i, t in enumerate(h.get('time', []))}
        ii = [idx.get((ko + pd.Timedelta(hours=k)).strftime('%Y-%m-%dT%H')) for k in range(3)]
        ii = [i for i in ii if i is not None and h['wind_speed_10m'][i] is not None]
        if not ii: continue
        out['viento' + fuente] = np.mean([h['wind_speed_10m'][i] for i in ii]); out['racha' + fuente] = max(h['wind_gusts_10m'][i] or 0 for i in ii)
        out['lluvia' + fuente] = sum(h['precipitation'][i] or 0 for i in ii); out['temp' + fuente] = np.mean([h['temperature_2m'][i] for i in ii])
    for k in ('viento', 'racha', 'lluvia', 'temp'):
        if k + '_x' not in out and k in out: out[k + '_x'] = out[k]
    return out
def busca(fecha, a, b):
    m = C[(abs((C.ko - fecha).dt.total_seconds()) < 36 * 3600) & (((C.k_l == a) & (C.k_v == b)) | ((C.k_l == b) & (C.k_v == a)))]
    return m.iloc[0] if len(m) else None
def info(ko, visit, local, total=None):
    """Datos del partido: de la tabla de partidos si está; si no, sede del local (Grey Cup: sede neutral) y tiempo de Open-Meteo."""
    f = busca(ko, visit, local)
    if f is not None:
        return dict(total=f.total, techo=f.techo, esperado=f.esperado, **{k: f[k] for k in ('viento', 'racha', 'lluvia', 'temp', 'viento_x', 'racha_x', 'lluvia_x', 'temp_x')})
    sede = SEDE.get(GREY.get(ko.strftime('%Y-%m-%d'), local))
    if not sede: return dict(total=total, techo=np.nan, esperado=np.nan)
    return dict(total=total, techo=sede[2], esperado=np.nan, **tiempo(sede[0], sede[1], ko))
AP = []
def dec_americana(o):
    o = float(o); return 1 + (o / 100 if o > 0 else 100 / -o)
# a) ESPN 2022 (Caesars u otra casa: línea y cuota del menos)
for r in C[pd.to_numeric(C.total_linea, errors='coerce').notna()].itertuples():
    lin = float(r.total_linea); cu = dec_americana(r.cuota_under) if str(r.cuota_under) not in ('', 'nan') else 1.909
    res = 0.5 if r.total == lin else (1 if r.total < lin else 0)
    AP.append(dict(ko=r.ko, origen='espn_' + str(r.proveedor)[:12], linea=lin, cuota=cu, gana=res, eqs=(r.k_v, r.k_l),
                   **info(r.ko, r.k_v, r.k_l)))
# Kalshi: juegos (inicio real y total final)
try: KM = json.load(gzip.open(f'{D}/mercado/kalshi_cfl.json.gz', 'rt'))
except Exception: KM = []
porev = collections.defaultdict(list)
for m in KM:
    if str(m.get('ticker', '')).startswith('KXCFLTOTAL'): porev[m['event_ticker']].append(m)
JK = {}
for ev, ms in porev.items():
    cod = ev.split('-')[1][7:].replace('CAL', 'CGY').replace('SAS', 'SSK')
    eqs = []
    i = 0
    while i < len(cod):
        for c in ('SSK', 'WPG', 'HAM', 'TOR', 'OTT', 'MTL', 'EDM', 'CGY', 'BC'):
            if cod.startswith(c, i): eqs.append(c); i += len(c); break
        else: i += 1
    occ = next((m.get('occurrence_datetime') for m in ms if m.get('occurrence_datetime')), None)
    tot = None
    for m in ms:
        try: tot = float(m.get('expiration_value')); break
        except Exception: pass
    if len(eqs) != 2 or not occ: continue
    ko = pd.Timestamp(occ[:19])
    JK[(ko.strftime('%Y-%m-%d'), tuple(sorted(eqs)))] = dict(ko=ko, visit=eqs[0], local=eqs[1], total=float(tot) if tot else None, ms=ms)
print('Kalshi: partidos CFL con escalera de total', len(JK))
# b) Polymarket
try: PM = json.load(gzip.open(f'{D}/mercado/poly_cfl.json.gz', 'rt'))
except Exception: PM = []
npm = 0; ya = set()
for m in PM:
    if m['tipo'] != 'ou' or not m.get('trades'): continue
    ini = m.get('game_start') or m.get('inicio')
    if not ini: continue
    ko = pd.Timestamp(str(ini).replace('Z', '').replace('+00', '').strip()[:19])
    eqs = [clave_eq(x) for x in (m['evento'] or '').split(' vs')]
    if len(eqs) < 2 or None in eqs: continue
    try: lin = float(m.get('linea') or m['pregunta'].split('O/U')[1].strip())
    except Exception: continue
    t0, t1 = (ko - pd.Timedelta(hours=12)).timestamp(), (ko - pd.Timedelta(minutes=5)).timestamp()
    pr, vol = [], []
    for ts, l, p, sz in m['trades']:
        if ts is None or not (t0 <= ts < t1) or l != 'u': continue
        pr.append(float(p)); vol.append(float(sz or 0))
    if not pr: continue
    pu = float(np.average(pr, weights=np.array(vol) + 1e-9))
    jk = JK.get((ko.strftime('%Y-%m-%d'), tuple(sorted(eqs))))
    it = info(ko, eqs[0], eqs[1], jk['total'] if jk else None)
    if it.get('total') is not None and not (isinstance(it['total'], float) and np.isnan(it['total'])):
        res = 0.5 if it['total'] == lin else (1 if it['total'] < lin else 0)
    else:
        fin = json.loads(m['precios_finales']) if isinstance(m['precios_finales'], str) else m['precios_finales']
        outs = json.loads(m['outcomes']) if isinstance(m['outcomes'], str) else m['outcomes']
        if not fin or not m.get('cerrado'): continue
        iu = outs.index('Under') if 'Under' in outs else 1
        res = 1 if float(fin[iu]) > 0.9 else (0 if float(fin[iu]) < 0.1 else 0.5)
    AP.append(dict(ko=ko, origen='polymarket', linea=lin, cuota=1 / max(pu, 0.01), gana=res, eqs=tuple(eqs), n_ops=len(pr), **it))
    ya.add((ko.strftime('%Y-%m-%d'), tuple(sorted(eqs)))); npm += 1
print('apuestas Polymarket con operaciones reales del «Menos» en las 12 h previas:', npm)
# c) Kalshi: «No» a «más de x» con la x más cercana al 50 %, si el partido no está ya en Polymarket (comisión de tomador incluida)
nk = 0
for clave, jk in JK.items():
    if clave in ya: continue
    ko = jk['ko']; t0, t1 = ko - pd.Timedelta(hours=12), ko - pd.Timedelta(minutes=5)
    mejor = None
    for m in jk['ms']:
        pr, vol = [], []
        for ts, yp, cnt, side in m.get('trades') or []:
            t = pd.Timestamp(ts[:19])
            if not (t0 <= t < t1) or yp is None: continue
            pr.append(float(yp)); vol.append(float(cnt or 0))
        if len(pr) < 2: continue
        py = float(np.average(pr, weights=np.array(vol) + 1e-9))
        if mejor is None or abs(py - 0.5) < abs(mejor[1] - 0.5): mejor = (m, py, len(pr))
    if not mejor: continue
    m, py, nops = mejor; pn = 1 - py
    fee = math.ceil(0.07 * pn * (1 - pn) * 100) / 100
    lin = float(m.get('floor_strike'))
    it = info(ko, jk['visit'], jk['local'], jk['total'])
    if it.get('total') is not None and not (isinstance(it['total'], float) and np.isnan(it['total'])):
        res = 0.5 if it['total'] == lin else (1 if it['total'] < lin else 0)
    elif m.get('result') in ('yes', 'no'): res = 1 if m['result'] == 'no' else 0
    else: continue
    AP.append(dict(ko=ko, origen='kalshi', linea=lin, cuota=1 / (pn + fee), gana=res, eqs=(jk['visit'], jk['local']), n_ops=nops, **it))
    nk += 1
print('apuestas Kalshi (partidos sin Polymarket):', nk)
A = pd.DataFrame(AP)
if len(A):
    A = A.sort_values('ko').reset_index(drop=True)
    A['pnl'] = np.where(A.gana == 0.5, 0.0, np.where(A.gana == 1, A.cuota - 1, -1.0))
    for k in ('viento', 'racha', 'lluvia', 'temp', 'viento_x', 'racha_x', 'lluvia_x', 'temp_x', 'techo', 'esperado', 'total'):
        A[k] = pd.to_numeric(A[k], errors='coerce') if k in A else np.nan
    print(f'apuestas totales: {len(A)} ({A.ko.min():%Y-%m-%d} … {A.ko.max():%Y-%m-%d}) por origen {dict((k, int(v)) for k, v in A.origen.str[:10].value_counts().items())}; con tiempo {int(A.viento.notna().sum())}')
    print(f'«Menos» en TODOS los partidos: ROI {100*A.pnl.mean():+.1f} % (n {len(A)}), menos gana {100*(A.gana==1).mean():.1f} %, cuota media {A.cuota.mean():.3f}')
    n = len(A); c1, c2 = int(n * .5), int(n * .75)
    T = [np.arange(n) < c1, (np.arange(n) >= c1) & (np.arange(n) < c2), np.arange(n) >= c2]
    print(f'ENTRENO hasta {A.ko[c1-1]:%Y-%m-%d} · ELEGIR hasta {A.ko[c2-1]:%Y-%m-%d} · CIEGO después (tiempo previsto)')
    W = {k: pd.Series(np.where(T[2], A[f'{k}_x'], A[k]), index=A.index) for k in ('viento', 'racha', 'lluvia', 'temp')}
    def zr(x):
        n = len(x)
        if n < 8: return n, float('nan'), 0.0
        sd = x.std(ddof=1)
        return n, 100 * x.mean(), (x.mean() / sd * math.sqrt(n)) if sd > 0 else 0.0
    APR, NV, NF = [], 0, 0
    def fam(nom, vs):
        global NV, NF
        NF += 1; NV += len(vs)
        fil = [(et, *[zr(A.pnl.values[m.fillna(False).values & t]) for t in T]) for et, m in vs]
        for et, tr, el, ci in fil: print(f'   {nom:30s} {et:20s} entreno {tr[1]:+6.1f}% n{tr[0]:3d} | elegir {el[1]:+6.1f}% n{el[0]:3d} z{el[2]:+.2f} | CIEGO {ci[1]:+6.1f}% n{ci[0]:3d} z{ci[2]:+.2f}')
        ok = [f for f in fil if f[1][2] > 0.5 and f[2][2] > 0.5]
        if ok:
            et, tr, el, ci = max(ok, key=lambda f: f[2][2]); a = ci[1] > 0 and ci[2] > 1.65
            print(('✅ APRUEBA ' if a else '✗ elegida, falla a ciegas ') + f'{nom} «{et}»: CIEGO {ci[1]:+.1f}% (n {ci[0]}, z {ci[2]:+.2f})')
            if a: APR.append((nom, et, round(ci[1], 1), ci[0], round(ci[2], 2)))
        else: print(f'   ✗ {nom}: no pasa entreno+elegir')
    fuera = A.techo != 1
    w, ra, ll, te = W['viento'], W['racha'], W['lluvia'], W['temp']
    fam('viento → menos', [(f'≥{u} mph', fuera & (w >= u)) for u in (10, 12, 15, 18)])
    fam('rachas → menos', [(f'racha ≥{u} mph', fuera & (ra >= u)) for u in (25, 30, 35)])
    fam('lluvia → menos', [(f'≥{u} mm', fuera & (ll >= u)) for u in (0.5, 1, 2)])
    fam('viento o lluvia → menos', [(f'≥{u} mph o ≥{v} mm', fuera & ((w >= u) | (ll >= v))) for u, v in ((12, 1), (15, 2))])
    fam('frío → menos', [(f'≤{u} °C', fuera & (te <= u)) for u in (0, 5, 10)])
    fam('calma → menos (contraste, no debería ganar)', [('<6 mph y seco', fuera & (w < 6) & (ll == 0))])
    fam('techo → menos (placebo)', [('BC Place/Rogers', A.techo == 1)])
    print(f'\nCFL total: {NF} familias, {NV} variantes. Esperadas por azar ≈ {0.05 * NF:.1f} aprobadas (z>1,65 en el ciego con signo correcto, 5 % por familia).')
    print('APRUEBAN:', APR or 'ninguna')
    # todo junto (sin dividir): ¿qué dice la muestra entera?
    print('\nMuestra entera (sin protocolo, solo descriptivo):')
    for nom, m in (('viento ≥10 mph', fuera & (A.viento_x >= 10)), ('viento ≥15 mph', fuera & (A.viento_x >= 15)), ('lluvia ≥1 mm', fuera & (A.lluvia_x >= 1)),
                   ('resto (aire libre, <10 mph, seco)', fuera & (A.viento_x < 10) & (A.lluvia_x < 1))):
        x = A.pnl[m.fillna(False)]
        if len(x): print(f'   {nom:34s} n {len(x):3d} ROI menos {100*x.mean():+6.1f} % · menos gana {100*(A.gana[m.fillna(False)]==1).mean():.0f} %')
    # 3) ¿la línea ya mueve con el viento?
    q = A[A.esperado.notna() & A.viento_x.notna() & fuera]
    if len(q) > 30:
        b, se = ols((q.linea - q.esperado).values, [q.viento_x.values, q.lluvia_x.values])
        b2, se2 = ols((q.total - q.linea).values, [q.viento_x.values, q.lluvia_x.values])
        print(f'\n3) ¿Descuenta la línea el tiempo? (n {len(q)}) línea − esperado ~ viento previsto: {b[1]:+.2f} pts/mph (z {b[1]/se[1]:+.1f}), lluvia {b[2]:+.2f} pts/mm (z {b[2]/se[2]:+.1f})')
        print(f'   total − línea ~ viento previsto: {b2[1]:+.2f} pts/mph (z {b2[1]/se2[1]:+.1f}), lluvia {b2[2]:+.2f} pts/mm (z {b2[2]/se2[2]:+.1f})  (negativo = la línea se queda corta)')
    A.to_csv(f'{D}/apuestas_cfl.csv', index=False)
print('\nRESUMEN físico (aire libre):')
for lg, (n, tm, bv, zv, bl, zl) in RES.items():
    print(f'   {lg:18s} n {n:5d} total {tm:5.1f} · viento {bv:+.2f} pts/mph (z {zv:+.1f}) · lluvia {bl:+.2f} pts/mm (z {zl:+.1f})')
