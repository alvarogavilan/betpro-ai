"""Comité de tenis: ATP y WTA de tennis-data.co.uk (2012-2026) con cuotas de Bet365, Pinnacle, máxima y media.
Familias: A tramos de cuota · B Bet365 vs Pinnacle · C Bet365 vs media · D Elo por superficie vs Bet365 · E ranking vs Bet365 ·
F Elo + Pinnacle. Tramos: ENTRENAR (≤2019) · ELEGIR (2020-2022) · CIEGO (2023-hoy). Se liquida a la cuota de Bet365.
Datos: tennis-data.co.uk vía Hugging Face (shalevt/Tennis_Betting_Correlation, 2012-2023); la web original bloquea las descargas automáticas.
Uso: python3 comite_tenis.py <dir con *.xlsx> <salida.txt> [corte1 corte2]
"""
import sys, os, glob, math
import numpy as np, pandas as pd
DIR, OUT = sys.argv[1:3]
L = []
def P(*a):
    s = ' '.join(str(x) for x in a); L.append(s); print(s, flush=True)
dfs = []
for f in sorted(glob.glob(os.path.join(DIR, '*.xls*'))):
    try: d = pd.read_excel(f)
    except Exception as e: P('no se pudo leer', f, e); continue
    d['circuito'] = 'WTA' if 'w' in os.path.basename(f) else 'ATP'; dfs.append(d)
D = pd.concat(dfs, ignore_index=True)
if 'Tour' in D.columns: D['circuito'] = D.Tour.fillna(D.circuito)
C1, C2 = (sys.argv[3], sys.argv[4]) if len(sys.argv) > 4 else ('2020-01-01', '2023-01-01')
for c in ['B365W', 'B365L', 'PSW', 'PSL', 'AvgW', 'AvgL', 'MaxW', 'MaxL', 'WRank', 'LRank']:
    D[c] = pd.to_numeric(D.get(c), errors='coerce')
D['f'] = pd.to_datetime(D.Date, errors='coerce')
D = D.dropna(subset=['f', 'B365W', 'B365L', 'Winner', 'Loser']).sort_values('f').reset_index(drop=True)
D = D[D.get('Comment', 'Completed').fillna('Completed').astype(str).str.startswith('Compl')]
P(f'Partidos: {len(D)} · {D.f.min().date()}..{D.f.max().date()} · ATP {int((D.circuito=="ATP").sum())} WTA {int((D.circuito=="WTA").sum())}')
# Elo general y por superficie, walk-forward
R, RS, N = {}, {}, {}; pe = []
for r in D.itertuples():
    w, l, s = (r.circuito, r.Winner), (r.circuito, r.Loser), str(r.Surface)
    a = 0.5 * R.get(w, 1500) + 0.5 * RS.get((w, s), 1500); b = 0.5 * R.get(l, 1500) + 0.5 * RS.get((l, s), 1500)
    p = 1 / (1 + 10 ** (-(a - b) / 400)); pe.append((p, N.get(w, 0), N.get(l, 0)))
    for dct, kw, kl in ((R, w, l), (RS, (w, s), (l, s))):
        ra, rb = dct.get(kw, 1500), dct.get(kl, 1500); e = 1 / (1 + 10 ** (-(ra - rb) / 400))
        k = 250 / (N.get(w, 0) + 5) ** 0.4
        dct[kw] = ra + k * (1 - e); dct[kl] = rb - k * (1 - e)
    N[w] = N.get(w, 0) + 1; N[l] = N.get(l, 0) + 1
D['pe_w'] = [x[0] for x in pe]; D['nw'] = [x[1] for x in pe]; D['nl'] = [x[2] for x in pe]
def lado(d, gana):
    W = 'W' if gana else 'L'; O = 'L' if gana else 'W'
    ps = (1 / d[f'PS{W}']) / (1 / d[f'PS{W}'] + 1 / d[f'PS{O}']); av = (1 / d[f'Avg{W}']) / (1 / d[f'Avg{W}'] + 1 / d[f'Avg{O}'])
    rk = d[f'{W}Rank']; ro = d[f'{O}Rank']
    return pd.DataFrame(dict(f=d.f, circuito=d.circuito, cuota=d[f'B365{W}'], gana=float(gana), p_pin=ps, p_avg=av,
        p_elo=d.pe_w if gana else 1 - d.pe_w, n_min=np.minimum(d.nw, d.nl), rank_mejor=(rk < ro).astype(float)))
X = pd.concat([lado(D, True), lado(D, False)], ignore_index=True)
X = X[(X.cuota > 1.01)]
S = {'tr': X[X.f < C1], 'se': X[(X.f >= C1) & (X.f < C2)], 'te': X[X.f >= C2]}
P(f'Tramos: entrenar < {C1} · elegir < {C2} · ciego ≥ {C2}')
P('Selecciones:', {k: len(v) for k, v in S.items()})
reglas = []
for c in ['ATP', 'WTA', '*']:
    for a, b in [(1.0, 1.3), (1.3, 1.6), (1.6, 2.0), (2.0, 3.0), (3.0, 5.0), (5.0, 100)]:
        reglas.append(('A tramo de cuota', f'{c} cuota {a}-{b}', lambda x, c=c, a=a, b=b: ((x.circuito == c) | (c == '*')) & (x.cuota >= a) & (x.cuota < b)))
    for thr in [0.0, 0.02, 0.04, 0.06, 0.1]:
        reglas.append(('B Bet365 vs Pinnacle', f'{c} valor vs Pinnacle ≥{thr}', lambda x, c=c, thr=thr: ((x.circuito == c) | (c == '*')) & (x.cuota * x.p_pin - 1 >= thr)))
        reglas.append(('C Bet365 vs media', f'{c} valor vs media ≥{thr}', lambda x, c=c, thr=thr: ((x.circuito == c) | (c == '*')) & (x.cuota * x.p_avg - 1 >= thr)))
    for thr in [0.03, 0.06, 0.1, 0.15]:
        reglas.append(('D Elo superficie', f'{c} Elo−Bet365 ≥{thr} (≥20 partidos)', lambda x, c=c, thr=thr: ((x.circuito == c) | (c == '*')) & (x.n_min >= 20) & (x.p_elo - 1 / x.cuota >= thr)))
        reglas.append(('F Elo + Pinnacle', f'{c} valor Pinnacle ≥0 y Elo−Pinnacle ≥{thr}', lambda x, c=c, thr=thr: ((x.circuito == c) | (c == '*')) & (x.n_min >= 20) & (x.cuota * x.p_pin >= 1) & (x.p_elo - x.p_pin >= thr)))
    for a, b in [(1.6, 2.5), (2.5, 4.0)]:
        reglas.append(('E ranking', f'{c} mejor ranking y cuota {a}-{b}', lambda x, c=c, a=a, b=b: ((x.circuito == c) | (c == '*')) & (x.rank_mejor == 1) & (x.cuota >= a) & (x.cuota < b)))
def st(r):
    if len(r) < 2: return np.nan, np.nan
    m = r.mean(); s = r.std(ddof=1) / math.sqrt(len(r)); return m, m / s if s else 0
filas = []
for fam, nom, f in reglas:
    row = dict(fam=fam, regla=nom)
    for k, x in S.items():
        m = f(x).fillna(False).values; y = x[m]; r = np.where(y.gana == 1, y.cuota - 1, -1.0)
        roi, z = st(r); row.update({f'{k}_n': int(m.sum()), f'{k}_roi': roi, f'{k}_z': z})
        if k == 'te' and m.sum() > 1:
            row['te_años'] = f"{int((y.assign(r=r).groupby(y.f.dt.year).r.sum() > 0).sum())}/{y.f.dt.year.nunique()}"
    filas.append(row)
R_ = pd.DataFrame(filas); R_['punt'] = R_[['tr_z', 'se_z']].min(axis=1)
v = R_.dropna(subset=['tr_roi', 'se_roi', 'te_roi'])
P(f'Reglas: {len(R_)} · correlación entrenar→elegir {v[["tr_roi","se_roi"]].corr().iloc[0,1]:+.2f} · elegir→ciego {v[["se_roi","te_roi"]].corr().iloc[0,1]:+.2f}')
ok = R_[(R_.tr_n >= 150) & (R_.se_n >= 100)]
P('\nMejor de cada familia → CIEGO:')
for fam, g in ok.groupby('fam'):
    b = g.sort_values('punt', ascending=False).iloc[0]
    P(f"  {fam:20s} | {b.regla:42s} | tr {b.tr_roi:+.1%} se {b.se_roi:+.1%} → CIEGO {b.te_roi:+.1%} n={b.te_n} z={b.te_z:+.2f} años {b.get('te_años','')}")
P('\nTop 12 por consistencia:')
for b in ok.sort_values('punt', ascending=False).head(12).itertuples():
    P(f"  {b.regla:46s} tr {b.tr_roi:+.1%} (z {b.tr_z:+.1f}) se {b.se_roi:+.1%} (z {b.se_z:+.1f}) → ciego {b.te_roi:+.1%} n={b.te_n} z={b.te_z:+.2f}")
apr = ok[(ok.punt >= 1.5) & (ok.te_roi > 0) & (ok.te_z >= 2)]
P('\nAPRUEBAN:', ', '.join(apr.regla) if len(apr) else 'ninguna')
open(OUT, 'w').write('\n'.join(L) + '\n')
