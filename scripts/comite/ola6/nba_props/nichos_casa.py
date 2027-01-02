"""Repetición (informa) de los nichos en DraftKings 2025-27 y 2023-25: real − casa y ganancia sin modelo."""
import pandas as pd; from evalua import zd
for f, n in (('Xh', '2023-25'), ('Z26', '2025-27')):
    X = pd.read_pickle(f'/tmp/claude-0/s/121186258727/scratchpad/{f}.pkl').sort_values('casa').drop_duplicates(['id', 'j', 'c'], keep='last'); C4 = X.c.isin(['pts', 'reb', 'ast', 'tpm']); est = C4 & (X.e_pts >= 20); print(n)
    for t, m in (('suplente→titular', C4 & (X.tit == 1) & (X.tit_10 <= .3)), ('1.º sin estrella', est & (X.e_n == 1)), ('2.º sin estrella', est & (X.e_n == 2)), ('nuevo en equipo', C4 & (X.n_eq <= 5) & (X.nj > 20)), ('titular, hándicap ≥12', C4 & (X.tit == 1) & (X.mm >= 24) & (X.sp.abs() >= 12))):
        d = X[m]; a, b, r = zd(d.y * d.co - 1, d.f), zd((1 - d.y) * d.cu - 1, d.f), zd(d.y - d.po + 1e-9, d.f); print(f'  {t:22s} n {len(d):5d} real−casa {r[1]:+.1f} pt (z {r[2]:+.1f}) · Más {a[1]:+.1f}% (z {a[2]:+.1f}) · Menos {b[1]:+.1f}% (z {b[2]:+.1f})')
