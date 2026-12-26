"""CIEGO (una vez) de las 4 reglas de memoria congeladas, con el impacto de 20 €. Uso: python3 -I examen.py <dir galgos> <dir trotones> <dir tiempo> <Greyhounds|Harness>"""
import sys, numpy as np
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from motor import *
np.seterr(all='ignore'); DG, DH, DT, tipo = sys.argv[1:5]; X = prepara(tipo, DG, DH, DT, True); C = {**cats(X, tipo), **cats2(X, tipo)}; base.COM = X.c.values; base.S = 34.; k = X.mk.values
for ini, K, u, merc in ([('t3', 20, .2, 'col')] if tipo == 'Harness' else [('g9', 60, .1, 'col'), ('g1', 20, .2, 'gan'), ('p5', 20, .1, 'col')]):
    v = next(C[n] for n in C if n.split()[0] == ini); g = merc == 'gan'; e, p = (X.e, X.pp) if g else (X.epl, X.ppl); o, f, vol, ok = (X.bsp, X.f, X.bvol, X.ok) if g else (X.pbsp, X.fp, X.PLACE_BSP_VOLUME, X.okp)
    se, sp, _ = memoria(X, v[0], np.asarray(v[1]), e.values, p.values); o, f, c = o.values.astype(float), f.values, X.c.values; z = (se / (sp + K) <= -u) & ok.values & (o < 30) & (o > 1.01) & (X.fase2 != 'MEM').values
    r = rl(f, o, c); ri, wi = lay_imp(f, o, vol); print(ini, merc, 'en contra', ' | '.join(f"{F[:3]} n {q.sum()} {(a := est(r[q], k[q]))['roi']:+.2f}% z {a['z']:+.2f}, con 20 € {(b := estw(ri[q], wi[q], k[q]))['roi']:+.2f}% z {b['z']:+.2f}, volumen BSP mediano {np.nanmedian(vol.values[q]):.0f} AUD" for F in FASES for q in [z & (X.fase == F).values]))
