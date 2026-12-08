# R6 Kaunitz en tenis y R7 sesgo favorito-longshot en tenis (tennis-data). Uso: python3 -I tenis_replicas.py combined.xlsx
import sys, math, numpy as np, pandas as pd
d = pd.read_excel(sys.argv[1]); d['Date'] = pd.to_datetime(d.Date, errors='coerce')
d = d.dropna(subset=['Date', 'Winner', 'Loser']).drop_duplicates(subset=['Date', 'Winner', 'Loser']).sort_values('Date').reset_index(drop=True)
num = lambda c: pd.to_numeric(d[c], errors='coerce').values
BW, BL, AW, AL, MW, ML = (num(c) for c in ('B365W', 'B365L', 'AvgW', 'AvgL', 'MaxW', 'MaxL'))
T = [(d.Date < '2019-01-01').values, ((d.Date >= '2019-01-01') & (d.Date < '2021-07-01')).values, (d.Date >= '2021-07-01').values]
def zr(x):
    x = x[~np.isnan(x)]; k = len(x)
    if k < 30: return k, float('nan'), 0.
    return k, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(k)
# cada partido: dos selecciones (ganador cobra BW-1, perdedor -1). Elegir con información previa (cuotas), no con el resultado.
def run(nombre, mW, mL):
    pw = np.where(mW, BW - 1, np.nan); pl = np.where(mL & ~mW, -1.0, np.nan)
    p = np.where(np.isnan(pw), pl, pw); r = [zr(p[t]) for t in T]
    print(f'  {nombre:36s} ' + ' | '.join(f'{lab} {a[1]:+6.1f}% n{a[0]:6d} z{a[2]:+.2f}' for lab, a in zip(('TRAIN', 'CHOOSE', 'BLIND'), r)))
    return r
NV = 0; out = []
print('partidos', len(d))
for a in (0.0, 0.01, 0.02, 0.03, 0.05):
    f = lambda B, A: (B > 1 / (1 / A - a)) & (B < 10)
    out.append(('R6 Kaunitz tenis alfa %.2f' % a, run('R6 Kaunitz tenis alfa %.2f' % a, f(BW, AW), f(BL, AL)))); NV += 1
for lo, hi in ((1.0, 1.15), (1.15, 1.3), (1.3, 1.5)):
    f = lambda B: (B >= lo) & (B < hi)
    out.append((f'R7 favorito {lo}-{hi}', run(f'R7 favorito {lo}-{hi}', f(BW), f(BL)))); NV += 1
for lo in (4, 6):
    out.append((f'R7 longshot ≥{lo}', run(f'R7 longshot ≥{lo}', BW >= lo, BL >= lo))); NV += 1
for nm, r in out:
    if r[0][2] > 1 and r[1][2] > 1: print('  pasa TRAIN/CHOOSE:', nm, 'BLIND', r[2], 'APRUEBA' if r[2][1] > 0 and r[2][2] > 1.65 and r[2][0] >= 80 else 'falla')
print('VARIANTES', NV)
