"""Comité del directo con estadísticas en vivo (ESPN jugada a jugada): 0-0, 1 gol y 2 goles en la 1ª parte.
Situación: minuto m (15-35) del 1.er tiempo con g goles. Apuesta: «otro gol antes del descanso» (más de g+0,5 en la 1ª parte).
Rasgos (todo anterior al minuto m): goles y diferencia, tiros / a puerta / bloqueados / al palo / córners totales y de los últimos
10 minutos, tiros desde dentro del área, rojas, amarillas, faltas, cuotas previas (DraftKings: línea de goles y cuotas, si las hay),
tasa de la liga. Modelos: M_base (lo que sabría una casa sin mirar el juego: liga + cuotas previas + reloj + marcador)
y M_vivo (lo mismo + presión del partido). Gradient boosting, entrenado por tramos cronológicos.
Cuotas simuladas de Bet365 (no hay histórico de cuotas en directo): «casa estándar» = M_base con 6 % de margen;
«casa lista» = M_vivo − 1 punto con 6 % de margen (el peor caso). Elegir en VALIDAR y examinar una sola vez en CIEGO.
Selección diaria: los K mejores del día por valor (K = 1, 2, 3, 5) frente a todos los que pasan.
Uso: python3 -I comite_vivo.py <dir con vivo__*.jsonl.gz> <salida.json>"""
import sys, json, gzip, glob, math, itertools, os
from collections import defaultdict
import numpy as np, pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
DIR, OUT = sys.argv[1:3]; L = []
def P(*a):
    s = ' '.join(str(x) for x in a); L.append(s); print(s, flush=True)
MINS = [15, 18, 20, 22, 25, 28, 30, 33, 35]
def ml_prob(ml):
    if ml is None: return np.nan
    ml = float(ml); return 100 / (ml + 100) if ml > 0 else -ml / (-ml + 100)
filas = []; vistos = set(); npart = 0; sincom = 0
for f in sorted(glob.glob(os.path.join(DIR, 'vivo__*.jsonl.gz'))):
    for l in gzip.open(f, 'rt'):
        if not l.strip(): continue
        r = json.loads(l)
        if r['id'] in vistos: continue
        vistos.add(r['id']); ev = [e for e in r['ev'] if (e[3] if len(e) > 3 else (1 if e[0] <= 45.15 else 2)) == 1]
        tiros = sum(1 for e in ev if e[1] in ('T', 'TP', 'TF', 'TB', 'P', 'G'))
        if len(r['ev']) < 15 or tiros == 0: sincom += 1; continue   # sin comentario jugada a jugada útil
        npart += 1
        goles = sorted(e[0] for e in ev if e[1] == 'G')
        if sum(1 for e in r['ev'] if e[1] == 'G') != (r.get('gl') or 0) + (r.get('gv') or 0): sincom += 1; npart -= 1; continue   # goles del comentario ≠ marcador
        cu = r.get('cu') or {}
        pl, pv, px = ml_prob(cu.get('l')), ml_prob(cu.get('v')), ml_prob(cu.get('x'))
        s = pl + pv + px if not any(map(np.isnan, (pl, pv, px))) else np.nan
        fecha = str(r.get('fecha') or '')[:10]
        for m in MINS:
            antes = [e for e in ev if e[0] < m]; g = sum(1 for e in antes if e[1] == 'G')
            if g > 2: continue
            def cuenta(tipos, desde=0, lado=None): return sum(1 for e in antes if e[1] in tipos and e[0] >= desde and (lado is None or e[2] == lado))
            T = ('T', 'TP', 'TF', 'TB', 'P', 'G'); TP = ('TP', 'P', 'G')
            area = sum(1 for e in antes if e[1] in T and len(e) > 4 and e[4] is not None and (e[4] >= 83 or e[4] <= 17))
            gl = sum(1 for e in antes if e[1] == 'G' and e[2] == 'l'); gv = g - gl
            filas.append(dict(id=r['id'], liga=r['liga'], fecha=fecha, m=m, g=g, dif=abs(gl - gv),
                tiros=cuenta(T), puerta=cuenta(TP), bloq=cuenta(('TB',)), palo=cuenta(('P',)), corner=cuenta(('C',)), area=area,
                tiros10=cuenta(T, m - 10), puerta10=cuenta(TP, m - 10), corner10=cuenta(('C',), m - 10), tiros5=cuenta(T, m - 5),
                rojas=cuenta(('R',)), amar=cuenta(('A',)), faltas=cuenta(('F',)), fuera=cuenta(('O',)),
                tiros_max=max(cuenta(T, lado='l'), cuenta(T, lado='v')), puerta_max=max(cuenta(TP, lado='l'), cuenta(TP, lado='v')),
                ou=cu.get('ou'), p_fav=(max(pl, pv) / s) if s == s else np.nan, p_x=(px / s) if s == s else np.nan,
                y=int(any(m <= x <= 45.15 for x in goles))))
D = pd.DataFrame(filas)
P(f'partidos con comentario jugada a jugada: {npart} (sin él: {sincom}) · situaciones: {len(D)} · ligas: {D.liga.nunique()}')
P(f'fechas {D.fecha.min()}..{D.fecha.max()}')
# tasa previa de la liga (solo partidos anteriores, encogida)
D = D.sort_values(['fecha', 'id', 'm']).reset_index(drop=True)
D['ligatasa'] = np.nan
acc = defaultdict(lambda: [0.0, 0])
for (fe, lg), idx in D.groupby(['fecha', 'liga']).groups.items():
    pass
tasa = D[D.m == 15].groupby('liga').y.mean()   # se recalcula walk-forward abajo
# cortes cronológicos
f = pd.to_datetime(D.fecha); c1, c2 = f.quantile(0.55), f.quantile(0.75)
D['fase'] = np.where(f < c1, 'entrenar', np.where(f < c2, 'validar', 'ciego'))
P(f"entrenar < {c1.date()} ≤ validar < {c2.date()} ≤ ciego · situaciones {D.fase.value_counts().to_dict()}")
tr = D[D.fase == 'entrenar']; D['ligatasa'] = D.liga.map(((tr.groupby('liga').y.sum() + 20 * tr.y.mean()) / (tr.groupby('liga').y.size() + 20))).fillna(tr.y.mean())
# ---- ¿Los tiros separan aciertos y fallos en el aviso real (2 goles, min 22 y 25)? ----
X = D[(D.g == 2) & (D.m.isin([22, 25]))].copy()
X['tir_pm'] = X.tiros / X.m * 25; X['pue_pm'] = X.puerta / X.m * 25
P('\n2 goles en el min 22/25:', X.fase.value_counts().to_dict(), 'acierto', round(100*X.y.mean(),1))
for col in ['tiros', 'puerta', 'tiros10', 'puerta10', 'corner', 'area', 'tiros_max', 'tir_pm']:
    q = X[X.fase != 'ciego'][col].quantile([1/3, 2/3]).values
    X['t'] = np.digitize(X[col], q)
    t = X.groupby(['t', 'fase']).y.agg(['mean', 'size']).unstack()
    P(f'{col:9s} cortes {q.round(1).tolist()}', ' | '.join(f"tercio{k}: " + ' '.join(f"{fa[:3]} {100*t.loc[k, ('mean', fa)]:.1f}% (n={int(t.loc[k, ('size', fa)])})" for fa in ('entrenar', 'validar', 'ciego')) for k in t.index))
# regla simple elegida fuera del ciego: quitar el tercio de menos tiros a puerta
for col in ['puerta', 'tiros', 'tir_pm', 'puerta10']:
    for k in [1, 2, 3]:
        for fa in ('entrenar', 'validar', 'ciego'):
            x = X[X.fase == fa]; a = x[x[col] < k]; b = x[x[col] >= k]
        P(f'{col}<{k}: ' + ' · '.join(f"{fa[:3]} fuera {100*X[(X.fase==fa)&(X[col]<k)].y.mean():.1f}% n={int(((X.fase==fa)&(X[col]<k)).sum())} / dentro {100*X[(X.fase==fa)&(X[col]>=k)].y.mean():.1f}%" for fa in ('entrenar','validar','ciego')))
X.to_csv('../tiros/situaciones_2goles.csv', index=False)
