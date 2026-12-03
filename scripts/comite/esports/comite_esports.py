"""Comité de esports: muchas familias de reglas sobre 7.285 partidos de Polymarket (precios antes del partido + Elo walk-forward).
Tres tramos cronológicos: ENTRENAR (ajustar modelos) · ELEGIR (escoger la mejor de cada familia) · CIEGO (se mira una vez).
Se apuesta a un precio REAL de antes del partido (6 h o 1 h antes) con un 5 % de margen tipo Bet365.
Uso: python3 -I comite_esports.py <D.pkl de historial_test.py> <historial.jsonl> <salida.json>
"""
import sys, json, math, itertools
import numpy as np, pandas as pd

DP, HIST, OUT = sys.argv[1:4]
L = []
def P(*a):
    s = ' '.join(str(x) for x in a); L.append(s); print(s, flush=True)
D = pd.read_pickle(DP).sort_values('fecha').reset_index(drop=True)
H = {}
for l in open(HIST):
    h = json.loads(l); H[h['id']] = h
D['eq1'] = [H[i]['equipos'][0] for i in D.id]; D['eq2'] = [H[i]['equipos'][1] for i in D.id]
D['inicio'] = [H[i]['inicio'] for i in D.id]
# forma reciente (últimos 5 en Polymarket, solo partidos anteriores)
from collections import defaultdict, deque
F = defaultdict(lambda: deque(maxlen=8)); f1 = []; f2 = []
for r in D.sort_values('inicio').itertuples():
    a, b = F[(r.juego, r.eq1)], F[(r.juego, r.eq2)]
    f1.append(np.mean(a) if len(a) >= 3 else np.nan); f2.append(np.mean(b) if len(b) >= 3 else np.nan)
    a.append(r.y); b.append(1 - r.y)
D.loc[D.sort_values('inicio').index, 'f1'] = f1; D.loc[D.sort_values('inicio').index, 'f2'] = f2
logit = lambda p: np.log(p / (1 - p))
n = len(D); c1, c2 = D.fecha.iloc[int(n * 0.45)], D.fecha.iloc[int(n * 0.7)]
TR, SE, TE = D[D.fecha < c1], D[(D.fecha >= c1) & (D.fecha < c2)], D[D.fecha >= c2]
P(f'Partidos {n}: entrenar {TR.fecha.min()}..{TR.fecha.max()} ({len(TR)}) · elegir ..{SE.fecha.max()} ({len(SE)}) · ciego {TE.fecha.min()}..{TE.fecha.max()} ({len(TE)})')
M = 0.05

def evalua(d, lado1, sel, precio):
    """lado1: bool (apuesta al equipo 1); sel: bool; precio: columna con la prob. del equipo 1 al apostar."""
    pm = d[precio].values; ok = sel & np.isfinite(pm) & (pm > 0.03) & (pm < 0.97)
    pl = np.where(lado1, pm, 1 - pm); g = np.where(lado1, d.y.values == 1, d.y.values == 0)
    q = 1 / pl * (1 - M); r = np.where(g, q - 1, -1.0)[ok]
    return r, d.fecha.values[ok], q[ok]
def stats(r):
    if len(r) < 2: return dict(n=len(r), roi=np.nan, z=np.nan)
    m = r.mean(); se = r.std(ddof=1) / math.sqrt(len(r)); return dict(n=len(r), roi=m, z=m / se if se else 0)

reglas = []   # (familia, nombre, función d -> (lado1, sel, precio))
# A) favorito/tapado por tramo de precio
for pr in ['p_p6', 'p_p1']:
    for a, b in [(0.05, 0.25), (0.25, 0.4), (0.4, 0.5), (0.5, 0.6), (0.6, 0.75), (0.75, 0.9), (0.9, 0.97)]:
        def f(d, pr=pr, a=a, b=b):
            pm = d[pr].values; l1 = (pm >= a) & (pm < b); l2 = ((1 - pm) >= a) & ((1 - pm) < b)
            return l1 | ~l2 & False, (l1 | l2), pr   # se resuelve abajo
        reglas.append(('A tramo de precio', f'{pr} lado con precio {a:.2f}-{b:.2f}', ('tramo', pr, a, b)))
# B) movimiento del precio (apertura→6 h, 24 h→1 h, 6 h→1 h): seguirlo o ir en contra
for (de, a_) in [('p_apertura', 'p_p6'), ('p_p24', 'p_p1'), ('p_p6', 'p_p1'), ('p_apertura', 'p_p1')]:
    for thr in [0.03, 0.06, 0.10, 0.15]:
        for modo in ['sigue', 'contra']:
            reglas.append(('B movimiento', f'{de}→{a_} ≥{thr:.2f} {modo}', ('mov', de, a_, thr, modo)))
# C) Elo y movimiento de acuerdo: el precio ya va hacia donde dice el Elo
for thr in [0.03, 0.05, 0.08]:
    for mv in [0.02, 0.05]:
        for pr in ['p_p6', 'p_p1']:
            reglas.append(('C Elo+movimiento', f'Elo−{pr} ≥{thr} y apertura→{pr} ≥{mv} mismo lado', ('elomov', pr, thr, mv)))
# D) modelo combinado (regresión logística entrenada): logit precio + logit Elo + forma + Bo + juego
for pr in ['p_p6', 'p_p1']:
    for thr in [0.0, 0.02, 0.04, 0.06, 0.08]:
        reglas.append(('D modelo combinado', f'{pr} ventaja modelo ≥{thr:.2f}', ('modelo', pr, thr)))
# E) mercados pequeños (poco volumen = menos eficientes), Elo vs precio
for pr in ['p_p6', 'p_p1']:
    for vmax in [2000, 10000, 50000]:
        for thr in [0.05, 0.10]:
            reglas.append(('E poco volumen', f'{pr} volumen < {vmax} y Elo−precio ≥{thr}', ('vol', pr, vmax, thr)))

def ajustar_modelo(d, pr):
    x = d.dropna(subset=[pr]); x = x[(x[pr] > 0.02) & (x[pr] < 0.98)]
    X = np.column_stack([logit(x[pr].clip(.02, .98)), logit(x.pe.clip(.02, .98)), (x.f1.fillna(.5) - x.f2.fillna(.5)), np.ones(len(x))])
    w = np.zeros(4); w[0] = 1.0
    for _ in range(300):   # Newton
        p = 1 / (1 + np.exp(-X @ w)); g = X.T @ (x.y.values - p); Hh = -(X * (p * (1 - p))[:, None]).T @ X - 1e-3 * np.eye(4)
        w -= np.linalg.solve(Hh, g)
    return w
MOD = {pr: ajustar_modelo(TR, pr) for pr in ['p_p6', 'p_p1']}
P('Modelo combinado (pesos: precio, Elo, forma, constante):', {k: np.round(v, 3).tolist() for k, v in MOD.items()})

def aplica(d, spec):
    t = spec[0]; y1 = np.zeros(len(d), bool); s = np.zeros(len(d), bool)
    if t == 'tramo':
        _, pr, a, b = spec; pm = d[pr].values; l1 = (pm >= a) & (pm < b); l2 = ((1 - pm) >= a) & ((1 - pm) < b)
        return l1, l1 | l2, pr
    if t == 'mov':
        _, de, a_, thr, modo = spec; mv = d[a_].values - d[de].values; s = np.abs(mv) >= thr
        y1 = mv > 0 if modo == 'sigue' else mv < 0; return y1, s, a_
    if t == 'elomov':
        _, pr, thr, mv = spec; dif = d.pe.values - d[pr].values; mov = d[pr].values - d.p_apertura.values
        y1 = dif > 0; s = (np.abs(dif) >= thr) & (np.sign(mov) == np.sign(dif)) & (np.abs(mov) >= mv) & (d.na.values >= 5) & (d.nb.values >= 5); return y1, s, pr
    if t == 'modelo':
        _, pr, thr = spec; w = MOD[pr]; pm = d[pr].clip(.02, .98).values
        X = np.column_stack([logit(pm), logit(d.pe.clip(.02, .98).values), (d.f1.fillna(.5) - d.f2.fillna(.5)).values, np.ones(len(d))])
        p = 1 / (1 + np.exp(-X @ w)); ev1 = p / pm * (1 - M) - 1; ev2 = (1 - p) / (1 - pm) * (1 - M) - 1
        y1 = ev1 >= ev2; s = np.maximum(ev1, ev2) >= thr; return y1, s, pr
    if t == 'vol':
        _, pr, vmax, thr = spec; dif = d.pe.values - d[pr].values; v = d.vol.fillna(0).values
        return dif > 0, (v < vmax) & (np.abs(dif) >= thr) & (d.na.values >= 5) & (d.nb.values >= 5), pr

filas = []
for fam, nom, spec in reglas:
    row = dict(familia=fam, regla=nom)
    for tn, d in (('tr', TR), ('se', SE), ('te', TE)):
        y1, s, pr = aplica(d, spec); r, _, _ = evalua(d, y1, s, pr); st = stats(r)
        row.update({f'{tn}_n': st['n'], f'{tn}_roi': st['roi'], f'{tn}_z': st['z']})
    filas.append(row)
R = pd.DataFrame(filas)
P(f'\nReglas probadas: {len(R)}')
P('Correlación de ROI entre tramos (si es ~0, lo que se ve es suerte):',
  'entrenar→elegir', round(R[['tr_roi', 'se_roi']].corr().iloc[0, 1], 2), '· elegir→ciego', round(R[['se_roi', 'te_roi']].corr().iloc[0, 1], 2))
P('\nMejor de cada familia (elegida con ENTRENAR+ELEGIR; mínimo 40 apuestas en cada tramo) y su resultado CIEGO:')
elegidas = []
for fam, g in R.groupby('familia'):
    g = g[(g.tr_n >= 40) & (g.se_n >= 40)].copy()
    if g.empty: continue
    g['punt'] = g[['tr_z', 'se_z']].min(axis=1)
    b = g.sort_values('punt', ascending=False).iloc[0]; elegidas.append(b)
    P(f"  {fam:20s} | {b.regla:48s} | entrenar {b.tr_roi:+.1%} (n {b.tr_n}) · elegir {b.se_roi:+.1%} (n {b.se_n}) → CIEGO {b.te_roi:+.1%} (n {b.te_n}, z {b.te_z:+.2f})")
P('\nTop 10 reglas por consistencia (min z entrenar/elegir):')
R['punt'] = R[['tr_z', 'se_z']].min(axis=1)
for b in R[(R.tr_n >= 40) & (R.se_n >= 40)].sort_values('punt', ascending=False).head(10).itertuples():
    P(f"  {b.regla:55s} tr {b.tr_roi:+.1%} se {b.se_roi:+.1%} → ciego {b.te_roi:+.1%} (n {b.te_n}, z {b.te_z:+.2f})")
pas = [b for b in elegidas if b.punt > 1.0 and b.te_roi > 0 and b.te_z > 1.65]
P('\nVEREDICTO:', 'APRUEBAN ' + ', '.join(f'{b.familia}: {b.regla}' for b in pas) if pas else 'Ninguna familia supera el examen ciego con garantías (ROI > 0 y z > 1,65 tras elegir con z > 1 en los dos tramos previos).')
json.dump(dict(salida=L, reglas=R.drop(columns=['punt']).round(4).to_dict('records')), open(OUT, 'w'), ensure_ascii=False, indent=1, default=str)
