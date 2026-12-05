"""¿Sirve gratis el especialista «Valor contra Pinnacle» en las ligas nuevas de football-data (new_league_fixtures.csv trae
Pinnacle y Bet365 sin clave)? Historial: cuotas de CIERRE (PSC*, B365C*). Regla: Bet365 ≥ (1+u) × cuota justa de Pinnacle
(sin margen) y cuota ≤ 7. Elegir u con temporadas ≤ 2021, comprobar UNA vez en 2022+. Uso: python3 -I valor_nuevas.py <dir_csv> <salida.json>"""
import sys, glob, os, json, math
import numpy as np, pandas as pd
F = []
for fn in glob.glob(os.path.join(sys.argv[1], '*.csv')):
    d = pd.read_csv(fn, encoding='utf-8-sig', low_memory=False); d = d.loc[:, ~d.columns.str.startswith('Unnamed')]; F.append(d)
D = pd.concat(F, ignore_index=True)
D['f'] = pd.to_datetime(D.Date, dayfirst=True, errors='coerce')
for c in ['PSCH', 'PSCD', 'PSCA', 'B365CH', 'B365CD', 'B365CA']: D[c] = pd.to_numeric(D[c], errors='coerce')
D = D.dropna(subset=['f', 'PSCH', 'PSCD', 'PSCA', 'B365CH', 'B365CD', 'B365CA', 'Res'])
s = 1 / D.PSCH + 1 / D.PSCD + 1 / D.PSCA
filas = []
for lado, q, pp, gana in (('H', D.B365CH, 1 / D.PSCH / s, D.Res == 'H'), ('A', D.B365CA, 1 / D.PSCA / s, D.Res == 'A'), ('D', D.B365CD, 1 / D.PSCD / s, D.Res == 'D')):
    filas.append(pd.DataFrame(dict(f=D.f, liga=D.Country, lado=lado, q=q, ratio=q * pp, r=np.where(gana, q - 1, -1.0))))
X = pd.concat(filas, ignore_index=True); X = X[X.q <= 7]
def st(r):
    r = np.asarray(r); return dict(n=int(len(r)), roi=round(100 * r.mean(), 1) if len(r) else None, z=round(r.mean() / (r.std(ddof=1) or 1) * math.sqrt(len(r)), 2) if len(r) > 1 else None)
out = {}
print(f'partidos {len(D)} · {D.f.min().date()}..{D.f.max().date()} · ligas {D.Country.nunique()}')
for lados in ('HA', 'HAD'):
    for u in (0.02, 0.03, 0.05, 0.07, 0.10):
        sel = X[(X.ratio >= 1 + u) & X.lado.isin(list(lados))]
        a, b = st(sel[sel.f.dt.year <= 2021].r), st(sel[sel.f.dt.year >= 2022].r)
        out[f'{lados} u={u}'] = dict(elegir=a, ciego=b); print(f'{lados:3s} u={u:.2f}: ≤2021 {a} · 2022+ {b}')
json.dump(out, open(sys.argv[2], 'w'), indent=1)
