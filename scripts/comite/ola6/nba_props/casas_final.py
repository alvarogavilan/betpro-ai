"""Enmienda 1 (a): cuotas de 2025-26 y 2026-27 con hora posterior, no contaminadas por el directo según (d); y todas juntas, por temporada, mes y estadística."""
import numpy as np, pandas as pd
from casas_euros import reglas
from evalua import zd, ST
Z = pd.read_pickle('/tmp/claude-0/s/121186258727/scratchpad/Z26.pkl'); reglas(Z[Z.tr == 'después'], '(a) DraftKings 2025-26 y 2026-27, hora posterior')
Z = Z.sort_values('u').drop_duplicates(['id', 'j', 'c', 'casa'], keep='last'); reglas(Z, 'TODAS las horas 2025-27, la última de cada jugador y estadística')
reglas(Z[Z.f < '2026-07-01'], 'temporada 2025-26'); reglas(Z[Z.f >= '2026-10-01'], 'temporada 2026-27')
for c in ST: reglas(Z[(Z.c == c)], 'estadística ' + c)
Z['gap'] = Z.q - Z.po; print('\nDISCREPANCIA modelo − casa y lo real, 2025-27')
for a, b in ((-1, -.1), (-.1, -.05), (-.05, .05), (.05, .1), (.1, 1)): d = Z[(Z.gap > a) & (Z.gap <= b)]; r = zd(d.y - d.po + 1e-9, d.f); print(f'  {a:+.2f}..{b:+.2f} n {len(d):6d} modelo {100 * d.gap.mean():+5.1f} real {r[1]:+5.1f} (z {r[2]:+.1f})')
