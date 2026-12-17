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
C = P[P.liga == 'cfl'].copy()
def clave_eq(n):
    n = (n or '').lower()
    for k, v in (('sask', 'SSK'), ('winnipeg', 'WPG'), ('hamilton', 'HAM'), ('toronto', 'TOR'), ('ottawa', 'OTT'), ('montr', 'MTL'),
                 ('edmonton', 'EDM'), ('calgary', 'CGY'), ('b.c', 'BC'), ('bc ', 'BC'), ('british', 'BC'), ('lions', 'BC'), ('mtl', 'MTL')):
        if k in n: return v
    return None
C['k_l'] = C.local.map(clave_eq); C['k_v'] = C.visit.map(clave_eq)
def busca(fecha, a, b):
    m = C[(abs((C.ko - fecha).dt.total_seconds()) < 36 * 3600) & (((C.k_l == a) & (C.k_v == b)) | ((C.k_l == b) & (C.k_v == a)))]
    return m.iloc[0] if len(m) else None
AP = []  # apuestas: fecha, origen, linea, precio_decimal_menos, gana(1/0/push), fila partidos
def dec_americana(o):
    o = float(o); return 1 + (o / 100 if o > 0 else 100 / -o)
# a) ESPN 2022
for r in C[pd.to_numeric(C.total_linea, errors='coerce').notna()].itertuples():
    lin = float(r.total_linea); cu = dec_americana(r.cuota_under) if str(r.cuota_under) not in ('', 'nan') else 1.909
    res = 0.5 if r.total == lin else (1 if r.total < lin else 0)
    AP.append(dict(ko=r.ko, origen='espn_' + str(r.proveedor)[:12], linea=lin, cuota=cu, gana=res, idx=r.Index))
# b) Polymarket
try: PM = json.load(gzip.open(f'{D}/mercado/poly_cfl.json.gz', 'rt'))
except Exception: PM = []
npm = 0
for m in PM:
    if m['tipo'] != 'ou' or not m.get('trades'): continue
    ini = m.get('game_start') or m.get('inicio')
    if not ini: continue
    ko = pd.Timestamp(str(ini).replace('Z', '').replace('+00', '')[:19]).tz_localize(None)
    eqs = [clave_eq(x) for x in (m['evento'] or '').split(' vs')]
    if len(eqs) < 2 or None in eqs: continue
    fila = busca(ko, eqs[0], eqs[1])
    try: lin = float(m.get('linea') or m['pregunta'].split('O/U')[1].strip())
    except Exception: continue
    outs = json.loads(m['outcomes']) if isinstance(m['outcomes'], str) else m['outcomes']
    # precio del «Menos»: compra de Under a p o venta de Over a q (= Under a 1−q); ventana [ko−12 h, ko−5 min)
    t0, t1 = (ko - pd.Timedelta(hours=12)).timestamp(), (ko - pd.Timedelta(minutes=5)).timestamp()
    pr, vol = [], []
    for ts, side, out, p, sz in m['trades']:
        if ts is None or not (t0 <= ts < t1): continue
        p = float(p); sz = float(sz or 0)
        if out == 'Under' and side == 'BUY': pr.append(p); vol.append(sz)
        elif out == 'Over' and side == 'SELL': pr.append(1 - p); vol.append(sz)
    if not pr: continue
    pu = float(np.average(pr, weights=np.array(vol) + 1e-9))
    if fila is not None: res = 0.5 if fila.total == lin else (1 if fila.total < lin else 0)
    else:
        fin = json.loads(m['precios_finales']) if isinstance(m['precios_finales'], str) else m['precios_finales']
        if not fin or not m.get('cerrado'): continue
        iu = outs.index('Under') if 'Under' in outs else 1
        res = 1 if float(fin[iu]) > 0.9 else (0 if float(fin[iu]) < 0.1 else 0.5)
    AP.append(dict(ko=ko, origen='polymarket', linea=lin, cuota=1 / max(pu, 0.01), gana=res, idx=fila.name if fila is not None else None, eqs=eqs))
    npm += 1
print('apuestas Polymarket con precio real antes del inicio:', npm)
# c) Kalshi: «No» a «más de x» con la x más cercana al 50 %, si el partido no está ya en Polymarket
try: KM = json.load(gzip.open(f'{D}/mercado/kalshi_cfl.json.gz', 'rt'))
except Exception: KM = []
porev = collections.defaultdict(list)
for m in KM:
    if str(m.get('ticker', '')).startswith('KXCFLTOTAL'): porev[m['event_ticker']].append(m)
nk = 0
ya = {(a['ko'].date(), tuple(sorted(a.get('eqs', [])))) for a in AP if a['origen'] == 'polymarket'}
for ev, ms in porev.items():
    exp = min((m.get('expected_expiration_time') or m.get('close_time') or '') for m in ms)
    if not exp: continue
    ko = pd.Timestamp(exp[:19]) - pd.Timedelta(hours=3)
    cod = ev.split('-')[1][7:]
    eqs = [x for x in ('SSK', 'SAS', 'WPG', 'HAM', 'TOR', 'OTT', 'MTL', 'EDM', 'CGY', 'CAL', 'BC') if x in cod][:2]
    eqs = ['SSK' if x == 'SAS' else 'CGY' if x == 'CAL' else x for x in eqs]
    fila = busca(ko, *eqs) if len(eqs) == 2 else None
    if fila is not None: ko = fila.ko
    if len(eqs) == 2 and (ko.date(), tuple(sorted(eqs))) in ya: continue
    t0, t1 = ko - pd.Timedelta(hours=12), ko - pd.Timedelta(minutes=5)
    mejor = None
    for m in ms:
        pr, vol = [], []
        for ts, yp, cnt, side in m.get('trades') or []:
            t = pd.Timestamp(ts[:19])
            if not (t0 <= t < t1) or yp is None: continue
            pr.append(float(yp)); vol.append(float(cnt or 0))
        if not pr: continue
        py = float(np.average(pr, weights=np.array(vol) + 1e-9))
        if mejor is None or abs(py - 0.5) < abs(mejor[1] - 0.5): mejor = (m, py)
    if not mejor: continue
    m, py = mejor; pn = 1 - py
    fee = math.ceil(0.07 * pn * (1 - pn) * 100) / 100   # comisión de tomador de Kalshi por contrato
    lin = float(m.get('floor_strike'))
    if fila is not None: res = 0.5 if fila.total == lin else (1 if fila.total < lin else 0)
    elif m.get('result') in ('yes', 'no'): res = 1 if m['result'] == 'no' else 0
    else: continue
    AP.append(dict(ko=ko, origen='kalshi', linea=lin, cuota=1 / (pn + fee), gana=res, idx=fila.name if fila is not None else None, eqs=eqs))
    nk += 1
print('apuestas Kalshi (partidos sin Polymarket):', nk)
A = pd.DataFrame(AP)
if len(A):
    A = A.sort_values('ko').reset_index(drop=True)
    A['pnl'] = np.where(A.gana == 0.5, 0.0, np.where(A.gana == 1, A.cuota - 1, -1.0))
    for k in ('viento', 'racha', 'lluvia', 'temp', 'viento_x', 'racha_x', 'lluvia_x', 'temp_x', 'techo', 'esperado', 'total'):
        A[k] = [C.loc[i, k] if i is not None and not (isinstance(i, float) and np.isnan(i)) and i in C.index else np.nan for i in A.idx]
    print(f'apuestas totales: {len(A)} ({A.ko.min():%Y-%m-%d} … {A.ko.max():%Y-%m-%d}) por origen {{k: int(v) for k, v in A.origen.str[:10].value_counts().items()}}; con tiempo {int(A.viento.notna().sum())}')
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
    A.drop(columns=['idx']).to_csv(f'{D}/apuestas_cfl.csv', index=False)
print('\nRESUMEN físico (aire libre):')
for lg, (n, tm, bv, zv, bl, zl) in RES.items():
    print(f'   {lg:18s} n {n:5d} total {tm:5.1f} · viento {bv:+.2f} pts/mph (z {zv:+.1f}) · lluvia {bl:+.2f} pts/mm (z {zl:+.1f})')
