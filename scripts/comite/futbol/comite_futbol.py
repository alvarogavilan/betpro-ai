"""Comité de fútbol: 22 ligas europeas de football-data (2012-2026), cuotas de Bet365 a la APERTURA (cuando salen los picks)
y de cierre, Pinnacle de apertura y cierre. Mercados: 1X2, más/menos 2,5 goles y hándicap asiático.
Familias de reglas (cada una con varios umbrales):
  A tramos de cuota en Bet365 (favorito/tapado)          B Bet365 frente a Pinnacle a la apertura (casa blanda vs casa afilada)
  C Bet365 frente a la media del mercado                D Elo + forma frente a Bet365
  E movimiento previsto al cierre (modelo de cierre)     F combinaciones B+D
Tramos: ENTRENAR (hasta jun-2020) · ELEGIR (jul-2020..jun-2023) · CIEGO (jul-2023..hoy). Se liquida a la cuota de Bet365 de apertura.
Uso: python3 -I comite_futbol.py <dir csv football-data> <salida.json>
"""
import sys, os, glob, json, math, itertools
import numpy as np, pandas as pd

DIR, OUT = sys.argv[1:3]
L = []
def P(*a):
    s = ' '.join(str(x) for x in a); L.append(s); print(s, flush=True)
fs = sorted(glob.glob(os.path.join(DIR, '*.csv')))
cols = ['Div', 'Date', 'HomeTeam', 'AwayTeam', 'FTHG', 'FTAG', 'B365H', 'B365D', 'B365A', 'PSH', 'PSD', 'PSA', 'AvgH', 'AvgD', 'AvgA', 'MaxH', 'MaxD', 'MaxA',
        'B365>2.5', 'B365<2.5', 'P>2.5', 'P<2.5', 'Avg>2.5', 'Avg<2.5', 'AHh', 'B365AHH', 'B365AHA', 'PAHH', 'PAHA', 'AvgAHH', 'AvgAHA',
        'PSCH', 'PSCD', 'PSCA', 'PC>2.5', 'PC<2.5', 'AHCh', 'PCAHH', 'PCAHA', 'B365CH', 'B365CD', 'B365CA']
dfs = []
for f in fs:
    b = os.path.basename(f); temp = b.split('_')[1][:4] if '_' in b else ''
    if not temp.isdigit() or int(temp[:2]) < 12: continue   # Pinnacle desde 2012-13
    try: d = pd.read_csv(f, encoding='latin1', on_bad_lines='skip')
    except Exception: continue
    d.columns = [str(c).replace('\ufeff', '').replace('ï»¿', '').strip() for c in d.columns]
    d['Div'] = b.split('_')[0]   # desde 2024-25 los CSV traen BOM y la columna Div se perdía
    for c in cols:
        if c not in d.columns: d[c] = np.nan
    dfs.append(d[cols])
D = pd.concat(dfs, ignore_index=True)
D['f'] = pd.to_datetime(D.Date, dayfirst=True, errors='coerce', format='mixed')
for c in cols[4:]: D[c] = pd.to_numeric(D[c], errors='coerce')
D = D.dropna(subset=['f', 'FTHG', 'FTAG', 'B365H', 'B365D', 'B365A']).sort_values('f').reset_index(drop=True)
D = D.drop_duplicates(['Div', 'f', 'HomeTeam', 'AwayTeam'])
P(f'Partidos: {len(D)} · {D.f.min().date()}..{D.f.max().date()} · ligas {D.Div.nunique()}')

# Elo y forma walk-forward por liga
R, N = {}, {}; eh = []; ea = []
from collections import defaultdict, deque
FG = defaultdict(lambda: deque(maxlen=6)); fh = []; fa = []
for r in D.itertuples():
    kh, ka = (r.Div, r.HomeTeam), (r.Div, r.AwayTeam)
    a, b = R.get(kh, 1500.0), R.get(ka, 1500.0)
    p = 1 / (1 + 10 ** (-(a + 60 - b) / 400)); eh.append(p)
    fh.append(np.mean(FG[kh]) if len(FG[kh]) >= 3 else np.nan); fa.append(np.mean(FG[ka]) if len(FG[ka]) >= 3 else np.nan)
    s = 1.0 if r.FTHG > r.FTAG else 0.5 if r.FTHG == r.FTAG else 0.0
    k = 20 * (1 + abs(r.FTHG - r.FTAG)) ** 0.5
    R[kh] = a + k * (s - p); R[ka] = b - k * (s - p)
    FG[kh].append(r.FTHG - r.FTAG); FG[ka].append(r.FTAG - r.FTHG)
D['elo_h'] = eh; D['fh'] = fh; D['fa'] = fa
c1, c2 = pd.Timestamp('2020-07-01'), pd.Timestamp('2023-07-01')
TR, SE, TE = D[D.f < c1], D[(D.f >= c1) & (D.f < c2)], D[D.f >= c2]
P(f'Entrenar {len(TR)} · elegir {len(SE)} · ciego {len(TE)} (desde {c2.date()})')

def fair3(a, b, c):
    ia, ib, ic = 1 / a, 1 / b, 1 / c; s = ia + ib + ic; return ia / s, ib / s, ic / s
def fair2(a, b):
    ia, ib = 1 / a, 1 / b; s = ia + ib; return ia / s, ib / s

# Apuestas candidatas: una fila por (partido, selección) con cuota Bet365 de apertura, gana(1/0/0.5 nula) y señales
def selecciones(d):
    out = []
    y = np.sign(d.FTHG.values - d.FTAG.values); tot = d.FTHG.values + d.FTAG.values
    pin = np.array([fair3(*x) if np.all(np.isfinite(x)) else (np.nan,) * 3 for x in d[['PSH', 'PSD', 'PSA']].values])
    pinc = np.array([fair3(*x) if np.all(np.isfinite(x)) else (np.nan,) * 3 for x in d[['PSCH', 'PSCD', 'PSCA']].values])
    avg = np.array([fair3(*x) if np.all(np.isfinite(x)) else (np.nan,) * 3 for x in d[['AvgH', 'AvgD', 'AvgA']].values])
    for k, (col, g) in enumerate([('B365H', y > 0), ('B365D', y == 0), ('B365A', y < 0)]):
        e = d.elo_h.values if k == 0 else (1 - d.elo_h.values) if k == 2 else np.full(len(d), np.nan)
        out.append(pd.DataFrame(dict(f=d.f.values, div=d.Div.values, mercado=['1X2'] * len(d), sel=['HDA'[k]] * len(d), cuota=d[col].values,
            gana=g.astype(float), p_pin=pin[:, k], p_pinc=pinc[:, k], p_avg=avg[:, k], p_elo=e,
            forma=(d.fh.values - d.fa.values) * (1 if k == 0 else -1 if k == 2 else 0))))
    po = np.array([fair2(*x) if np.all(np.isfinite(x)) else (np.nan,) * 2 for x in d[['P>2.5', 'P<2.5']].values])
    pc = np.array([fair2(*x) if np.all(np.isfinite(x)) else (np.nan,) * 2 for x in d[['PC>2.5', 'PC<2.5']].values])
    ao = np.array([fair2(*x) if np.all(np.isfinite(x)) else (np.nan,) * 2 for x in d[['Avg>2.5', 'Avg<2.5']].values])
    for k, (col, g) in enumerate([('B365>2.5', tot > 2.5), ('B365<2.5', tot < 2.5)]):
        out.append(pd.DataFrame(dict(f=d.f.values, div=d.Div.values, mercado=['OU'] * len(d), sel=['O', 'U'][k], cuota=d[col].values, gana=g.astype(float),
            p_pin=po[:, k], p_pinc=pc[:, k], p_avg=ao[:, k], p_elo=np.nan, forma=0.0)))
    # hándicap asiático (línea de apertura AHh; liquidación con cuartos de línea)
    ah = d.AHh.values; m = d.FTHG.values - d.FTAG.values
    def liq(margen, linea):
        res = []
        for mm, ll in zip(margen, linea):
            if not np.isfinite(ll): res.append(np.nan); continue
            parts = [ll] if abs(ll * 4) % 2 == 0 else [ll - 0.25, ll + 0.25]
            v = np.mean([1.0 if mm + x > 0 else 0.5 if mm + x == 0 else 0.0 for x in parts]); res.append(v)
        return np.array(res)
    gh = liq(m, ah); ga = liq(-m, -ah)
    pa = np.array([fair2(*x) if np.all(np.isfinite(x)) else (np.nan,) * 2 for x in d[['PAHH', 'PAHA']].values])
    pac = np.array([fair2(*x) if np.all(np.isfinite(x)) else (np.nan,) * 2 for x in d[['PCAHH', 'PCAHA']].values])
    aa = np.array([fair2(*x) if np.all(np.isfinite(x)) else (np.nan,) * 2 for x in d[['AvgAHH', 'AvgAHA']].values])
    for k, (col, g) in enumerate([('B365AHH', gh), ('B365AHA', ga)]):
        ok = np.isfinite(d.AHCh.values) & (d.AHCh.values == d.AHh.values)   # cierre de Pinnacle solo si la línea no cambió
        out.append(pd.DataFrame(dict(f=d.f.values, div=d.Div.values, mercado=['AH'] * len(d), sel=['AH-L', 'AH-V'][k], cuota=d[col].values, gana=g,
            p_pin=pa[:, k], p_pinc=np.where(ok, pac[:, k], np.nan), p_avg=aa[:, k], p_elo=np.nan, forma=0.0)))
    X = pd.concat(out, ignore_index=True)
    return X[np.isfinite(X.cuota) & (X.cuota > 1.01) & np.isfinite(X.gana)]
S = {k: selecciones(d) for k, d in (('tr', TR), ('se', SE), ('te', TE))}
P('Selecciones candidatas:', {k: len(v) for k, v in S.items()})

def pnl(x):   # gana puede ser 0.5 (medio) en AH: devuelve beneficio por unidad
    g = x.gana.values; q = x.cuota.values
    return np.where(g == 1, q - 1, np.where(g == 0.75, 0.5 * (q - 1), np.where(g == 0.5, 0.0, np.where(g == 0.25, -0.5, -1.0))))
def stats(r):
    if len(r) < 2: return np.nan, np.nan
    m = r.mean(); se = r.std(ddof=1) / math.sqrt(len(r)); return m, (m / se if se else 0)

reglas = []
for mk in ['1X2', 'OU', 'AH']:
    sels = {'1X2': ['H', 'D', 'A', '*'], 'OU': ['O', 'U', '*'], 'AH': ['AH-L', 'AH-V', '*']}[mk]
    for sl in sels:
        for a, b in [(1.0, 1.6), (1.6, 2.2), (2.2, 3.2), (3.2, 5), (5, 50)]:
            reglas.append(('A tramo de cuota', f'{mk} {sl} cuota {a}-{b}', lambda x, mk=mk, sl=sl, a=a, b=b: (x.mercado == mk) & ((x.sel == sl) | (sl == '*')) & (x.cuota >= a) & (x.cuota < b)))
        for thr in [0.0, 0.02, 0.04, 0.06, 0.08]:
            reglas.append(('B Bet365 vs Pinnacle', f'{mk} {sl} valor vs Pinnacle ≥{thr:.2f}', lambda x, mk=mk, sl=sl, thr=thr: (x.mercado == mk) & ((x.sel == sl) | (sl == '*')) & (x.cuota * x.p_pin - 1 >= thr)))
            reglas.append(('C Bet365 vs media', f'{mk} {sl} valor vs media ≥{thr:.2f}', lambda x, mk=mk, sl=sl, thr=thr: (x.mercado == mk) & ((x.sel == sl) | (sl == '*')) & (x.cuota * x.p_avg - 1 >= thr)))
for sl in ['H', 'A', '*']:
    for thr in [0.03, 0.06, 0.10]:
        reglas.append(('D Elo vs Bet365', f'1X2 {sl} Elo−Bet365 ≥{thr}', lambda x, sl=sl, thr=thr: (x.mercado == '1X2') & ((x.sel == sl) | (sl == '*')) & (x.sel != 'D') & (x.p_elo - 1 / x.cuota * 0.95 >= thr)))
        reglas.append(('F Pinnacle + Elo', f'1X2 {sl} valor Pinnacle ≥0 y Elo−Pinnacle ≥{thr}', lambda x, sl=sl, thr=thr: (x.mercado == '1X2') & ((x.sel == sl) | (sl == '*')) & (x.sel != 'D') & (x.cuota * x.p_pin >= 1) & (x.p_elo - x.p_pin >= thr)))
    for fz in [0.5, 1.0, 1.5]:
        reglas.append(('D forma', f'1X2 {sl} forma (dif. goles últimos 6) ≥{fz}', lambda x, sl=sl, fz=fz: (x.mercado == '1X2') & ((x.sel == sl) | (sl == '*')) & (x.sel != 'D') & (x.forma >= fz)))

# E) modelo de CIERRE: con lo que se sabe a la apertura (Pinnacle, media, Bet365, Elo) prever la prob. de Pinnacle al cierre;
#    apostar si Bet365 apertura × prob. prevista al cierre − 1 ≥ umbral (la idea del método de empates, a todos los mercados)
def feats(x):
    lg = lambda p: np.log(np.clip(p, .01, .99) / (1 - np.clip(p, .01, .99)))
    return np.column_stack([lg(x.p_pin), lg(x.p_avg), lg(1 / x.cuota), np.nan_to_num(lg(x.p_elo.fillna(.5)) * (x.mercado == '1X2')), np.ones(len(x))])
W = {}
for mk in ['1X2', 'OU', 'AH']:
    x = S['tr'][(S['tr'].mercado == mk)].dropna(subset=['p_pin', 'p_avg', 'p_pinc'])
    X = feats(x); yv = np.log(np.clip(x.p_pinc, .01, .99) / (1 - np.clip(x.p_pinc, .01, .99)))
    W[mk] = np.linalg.lstsq(X, yv, rcond=None)[0]
P('Modelo de cierre (pesos logit: Pinnacle, media, Bet365, Elo, constante):', {k: np.round(v, 3).tolist() for k, v in W.items()})
def pcierre(x):
    out = np.full(len(x), np.nan)
    for mk, w in W.items():
        m = (x.mercado == mk).values; z = feats(x[m]) @ w; out[m] = 1 / (1 + np.exp(-z))
    return out
for k in S: S[k]['p_cierre_prev'] = pcierre(S[k])
for mk in ['1X2', 'OU', 'AH', '*']:
    for thr in [0.0, 0.01, 0.02, 0.03, 0.05]:
        reglas.append(('E modelo de cierre', f'{mk} valor al cierre previsto ≥{thr:.2f}', lambda x, mk=mk, thr=thr: ((x.mercado == mk) | (mk == '*')) & (x.cuota * x.p_cierre_prev - 1 >= thr)))

filas = []
for fam, nom, f in reglas:
    row = dict(familia=fam, regla=nom)
    for k, x in S.items():
        m = f(x).fillna(False).values if hasattr(f(x), 'fillna') else f(x)
        r = pnl(x[m]); roi, z = stats(r); row.update({f'{k}_n': int(m.sum()), f'{k}_roi': roi, f'{k}_z': z})
        if k == 'te' and m.sum() > 1:
            dd = x[m].assign(r=r); row['te_dias_verdes'] = float((dd.groupby(dd.f.dt.date).r.sum() > 0).mean())
            row['te_por_dia'] = float(m.sum() / max(1, dd.f.dt.date.nunique()))
            row['te_temporadas_verdes'] = f"{int((dd.groupby(dd.f.dt.year).r.sum() > 0).sum())}/{dd.f.dt.year.nunique()}"
    filas.append(row)
Rr = pd.DataFrame(filas)
P(f'\nReglas probadas: {len(Rr)}')
v = Rr.dropna(subset=['tr_roi', 'se_roi', 'te_roi'])
P('Correlación de ROI entre tramos: entrenar→elegir', round(v[['tr_roi', 'se_roi']].corr().iloc[0, 1], 2), '· elegir→ciego', round(v[['se_roi', 'te_roi']].corr().iloc[0, 1], 2))
Rr['punt'] = Rr[['tr_z', 'se_z']].min(axis=1)
ok = Rr[(Rr.tr_n >= 150) & (Rr.se_n >= 100)]
P('\nMejor de cada familia (elegida SOLO con entrenar+elegir) → examen CIEGO 2023-2026:')
for fam, g in ok.groupby('familia'):
    b = g.sort_values('punt', ascending=False).iloc[0]
    P(f"  {fam:22s} | {b.regla:46s} | tr {b.tr_roi:+.1%} (z {b.tr_z:+.1f}) se {b.se_roi:+.1%} (z {b.se_z:+.1f}) → CIEGO {b.te_roi:+.1%} n={b.te_n} z={b.te_z:+.2f}")
P('\nTop 15 reglas por consistencia (z mínima en entrenar y elegir) y su examen ciego:')
for b in ok.sort_values('punt', ascending=False).head(15).itertuples():
    P(f"  {b.regla:52s} tr {b.tr_roi:+.1%} se {b.se_roi:+.1%} → ciego {b.te_roi:+.1%} n={b.te_n} z={b.te_z:+.2f} días verdes {getattr(b, 'te_dias_verdes', float('nan')):.0%} temporadas {getattr(b, 'te_temporadas_verdes', '')}")
apr = ok[(ok.punt >= 1.5) & (ok.te_roi > 0) & (ok.te_z >= 2)].sort_values('te_z', ascending=False)
P('\nAPRUEBAN (z ≥ 1,5 en entrenar y elegir, y en el ciego ROI > 0 con z ≥ 2):')
for b in apr.itertuples(): P(f"  ✅ {b.regla}: ciego {b.te_roi:+.1%} en {b.te_n} apuestas (z {b.te_z:+.2f}), {b.te_por_dia:.1f} por día con partidos, temporadas verdes {b.te_temporadas_verdes}")
if apr.empty: P('  Ninguna.')
json.dump(dict(salida=L, reglas=Rr.drop(columns=['punt']).round(4).to_dict('records')), open(OUT, 'w'), ensure_ascii=False, indent=1, default=str)
