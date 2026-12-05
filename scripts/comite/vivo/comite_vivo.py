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
BASE = ['m', 'g', 'dif', 'ou', 'p_fav', 'p_x', 'ligatasa']
VIVO = BASE + ['tiros', 'puerta', 'bloq', 'palo', 'corner', 'area', 'tiros10', 'puerta10', 'corner10', 'tiros5', 'rojas', 'amar', 'faltas', 'fuera', 'tiros_max', 'puerta_max']
D[VIVO] = D[VIVO].apply(pd.to_numeric, errors='coerce').astype(float)
for c in VIVO:
    if D[c].isna().all(): D[c] = 0.0   # columna vacía (p. ej. sin cuotas previas en la muestra)
tr = D[D.fase == 'entrenar']
def gb(): return HistGradientBoostingClassifier(max_iter=300, learning_rate=0.04, max_leaf_nodes=24, min_samples_leaf=80, l2_regularization=1.0)
mb = gb().fit(tr[BASE], tr.y); mv = gb().fit(tr[VIVO], tr.y)
D['p_base'] = mb.predict_proba(D[BASE])[:, 1]; D['p_vivo'] = mv.predict_proba(D[VIVO])[:, 1]
from sklearn.metrics import log_loss, roc_auc_score
for fa in ('validar', 'ciego'):
    x = D[D.fase == fa]
    P(f'{fa}: log-loss base {log_loss(x.y, x.p_base):.4f} · vivo {log_loss(x.y, x.p_vivo):.4f} · AUC base {roc_auc_score(x.y, x.p_base):.3f} · vivo {roc_auc_score(x.y, x.p_vivo):.3f}')
MG = 0.06
# Bet365 no ofrece cuotas de más de ~8 en este mercado ni de menos de 1,05: se recorta igual
D['q_est'] = (1 / (D.p_base.clip(.12, .95) * (1 + MG))).clip(1.05, 8); D['q_lista'] = (1 / ((D.p_vivo - 0.01).clip(.12, .95) * (1 + MG))).clip(1.05, 8)
for c in ('est', 'lista'):
    D[f'ev_{c}'] = D.p_vivo * D[f'q_{c}'] - 1; D[f'pnl_{c}'] = np.where(D.y == 1, D[f'q_{c}'] - 1, -1.0)
def st(x, c):
    if len(x) == 0: return dict(n=0)
    r = x[f'pnl_{c}'].values; m_ = r.mean(); dia = x.groupby('fecha')[f'pnl_{c}'].sum()
    return dict(n=int(len(r)), roi=round(100 * m_, 2), z=round(m_ / (r.std(ddof=1) or 1) * math.sqrt(len(r)), 2), acierto=round(100 * x.y.mean(), 1),
                cuota=round(float(x[f'q_{c}'].mean()), 2), dias=int(len(dia)), dias_verdes=round(100 * float((dia > 0).mean()), 1))
R = {'situaciones': {}, 'reglas': {}, 'topk': {}}
# 1) panorama por estado: cuánto aporta la presión (ROI de todas las situaciones con valor ≥ u contra la casa estándar)
for g in (0, 1, 2):
    for fa in ('validar', 'ciego'):
        x = D[(D.fase == fa) & (D.g == g)]
        P(f'  {g} goles · {fa}: situaciones {len(x)}, gol antes del descanso {100 * x.y.mean():.1f} %')
# 2) reglas: estado × ventana de minutos × umbral de valor × cuota mínima; una apuesta por partido (la primera que salte)
VENT = {'15-20': (15, 20), '20-25': (20, 25), '25-30': (25, 30), '30-35': (30, 35), '15-35': (15, 35)}
res = []
for g, (vn, (a, b)), u, cmin in itertools.product((0, 1, 2), VENT.items(), (0.0, 0.03, 0.06, 0.10, 0.15), (1.3, 1.6, 2.0)):
    x = D[(D.g == g) & (D.m >= a) & (D.m <= b) & (D.ev_est >= u) & (D.q_est >= cmin)].drop_duplicates('id')
    v, c = x[x.fase == 'validar'], x[x.fase == 'ciego']
    if len(v) < 60: continue
    res.append(dict(g=g, ventana=vn, u=u, cmin=cmin, validar=st(v, 'est'), ciego_est=st(c, 'est'), ciego_lista=st(c, 'lista')))
for g in (0, 1, 2):
    cand = sorted([r for r in res if r['g'] == g], key=lambda r: -r['validar']['z'])[:5]
    P(f'\n=== {g} goles: mejores reglas elegidas en VALIDAR (casa estándar) → CIEGO ===')
    for r in cand:
        P(f"  min {r['ventana']} valor≥{r['u']} cuota≥{r['cmin']}: validar {r['validar']['roi']:+.1f}% z {r['validar']['z']:+.2f} n={r['validar']['n']} → "
          f"CIEGO casa estándar {r['ciego_est'].get('roi', 0):+.1f}% z {r['ciego_est'].get('z', 0):+.2f} n={r['ciego_est']['n']} días verdes {r['ciego_est'].get('dias_verdes')} · casa lista {r['ciego_lista'].get('roi', 0):+.1f}%")
    R['reglas'][g] = cand
# 3) los K mejores del día (todas las situaciones juntas, una por partido, ordenadas por valor contra la casa estándar)
P('\n=== Selección diaria: los K mejores del día (0, 1 y 2 goles juntos, valor ≥ u) ===')
for u in (0.03, 0.06, 0.10):
    x = D[(D.ev_est >= u) & (D.q_est >= 1.3)].sort_values('ev_est', ascending=False).drop_duplicates('id')
    for fa in ('validar', 'ciego'):
        y = x[x.fase == fa]
        for K in (1, 2, 3, 5, 999):
            z = y[y.groupby('fecha').cumcount() < K]
            s1, s2 = st(z, 'est'), st(z, 'lista'); R['topk'][f'{u}|{fa}|{K}'] = dict(est=s1, lista=s2)
            P(f"  valor≥{u} {fa:7s} K={'todos' if K == 999 else K:>5}: casa estándar {s1.get('roi', 0):+.1f}% (n={s1['n']}, z {s1.get('z', 0):+.2f}, días verdes {s1.get('dias_verdes')}) · casa lista {s2.get('roi', 0):+.1f}%")
# 4) importancia: cuánto cambia la probabilidad con la presión (ejemplo 0-0 min 25)
x = D[(D.fase == 'ciego') & (D.g == 0) & (D.m == 25)].copy()
if len(x):
    x['q'] = pd.qcut(x.p_vivo, 5, duplicates='drop')
    P('\n0-0 en el min 25 (ciego), por quintil de probabilidad con presión:\n' + x.groupby('q', observed=True).agg(n=('y', 'size'), gol=('y', 'mean'), tiros=('tiros', 'mean'), puerta=('puerta', 'mean'), base=('p_base', 'mean')).round(3).to_string())
json.dump(dict(R=R, log=L), open(OUT, 'w'), ensure_ascii=False, indent=1, default=str)
