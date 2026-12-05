"""Gran cálculo · tenis ATP: cuotas de tennis-data (Bet365, Pinnacle, máxima, media; 2020-2026) + estadísticas punto a
punto de cada jugador (TML/Sackmann, 1968-2026, circuito principal y challengers): Elo general y por superficie,
% de puntos ganados al saque y al resto (últimos 12 meses), ranking, edad, cansancio (partidos en 14 días), cara a cara.
Uso: python3 -I tenis.py <dir tml-data> <dir xlsx tennis-data> <salida.json>"""
import sys, os, glob, re, unicodedata, math, json
from collections import defaultdict, deque
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motor import predecir, examinar, aprueba, stats
TML, TD, OUT = sys.argv[1:4]
LOG = []
def P(*a):
    s = ' '.join(str(x) for x in a); LOG.append(s); print(s, flush=True)
def n(s): return re.sub(r'[^a-z]', '', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower())
def clave_tml(nombre):
    p = str(nombre).split(); return (n(' '.join(p[1:])) + '_' + n(p[0])[:1]) if len(p) > 1 else n(nombre)
def clave_td(nombre):
    p = str(nombre).strip().split(); return (n(' '.join(p[:-1])) + '_' + n(p[-1])[:1]) if len(p) > 1 else n(nombre)

M = pd.concat([pd.read_csv(f, low_memory=False) for f in sorted(glob.glob(os.path.join(TML, '*.csv'))) if re.match(r'\d{4}(_challenger)?\.csv$', os.path.basename(f))], ignore_index=True)
M['fecha'] = pd.to_datetime(M.tourney_date.astype(str), format='%Y%m%d', errors='coerce')
M = M.dropna(subset=['fecha']).sort_values(['fecha', 'tourney_id', 'match_num']).reset_index(drop=True)
P(f'TML: {len(M)} partidos {M.fecha.min().date()}..{M.fecha.max().date()}')
# rasgos walk-forward por jugador
ELO = defaultdict(lambda: 1500.0); ELOS = defaultdict(lambda: 1500.0); NJ = defaultdict(int)
SV = defaultdict(lambda: deque()); RT = defaultdict(lambda: deque()); REC = defaultdict(lambda: deque(maxlen=30)); H2H = defaultdict(int)
feat = {}
def k_elo(nj): return 250 / (nj + 5) ** 0.4
for r in M.itertuples():
    w, l = r.winner_name, r.loser_name; sup = str(r.surface)
    if r.fecha.year >= 2019:
        def pct(dq, f):
            x = [(a, b) for (d, a, b) in dq if (f - d).days <= 365]; A = sum(a for a, b in x); B = sum(b for a, b in x)
            return A / B if B >= 200 else np.nan
        def fat(j, f): return sum(1 for d in REC[j] if 0 <= (f - d).days <= 14)
        for a, b in ((w, l), (l, w)):
            feat[(clave_tml(a), clave_tml(b), r.fecha)] = dict(elo=ELO[a] - ELO[b], elos=ELOS[(a, sup)] - ELOS[(b, sup)], nj=min(NJ[a], 300) - min(NJ[b], 300),
                sv=pct(SV[a], r.fecha) - pct(SV[b], r.fecha), rt=pct(RT[a], r.fecha) - pct(RT[b], r.fecha), fat=fat(a, r.fecha) - fat(b, r.fecha), h2h=H2H[(a, b)] - H2H[(b, a)])
    pe = 1 / (1 + 10 ** ((ELO[l] - ELO[w]) / 400)); ka, kb = k_elo(NJ[w]), k_elo(NJ[l])
    ELO[w] += ka * (1 - pe); ELO[l] -= kb * (1 - pe)
    ps = 1 / (1 + 10 ** ((ELOS[(l, sup)] - ELOS[(w, sup)]) / 400)); ELOS[(w, sup)] += ka * (1 - ps); ELOS[(l, sup)] -= kb * (1 - ps)
    NJ[w] += 1; NJ[l] += 1; H2H[(w, l)] += 1; REC[w].append(r.fecha); REC[l].append(r.fecha)
    try:
        wsp, wsw = float(r.w_svpt), float(r.w_1stWon) + float(r.w_2ndWon); lsp, lsw = float(r.l_svpt), float(r.l_1stWon) + float(r.l_2ndWon)
        if wsp > 0 and lsp > 0 and not (math.isnan(wsp) or math.isnan(lsp) or math.isnan(wsw) or math.isnan(lsw)):
            SV[w].append((r.fecha, wsw, wsp)); SV[l].append((r.fecha, lsw, lsp)); RT[w].append((r.fecha, lsp - lsw, lsp)); RT[l].append((r.fecha, wsp - wsw, wsp))
            for j in (w, l):
                while SV[j] and (r.fecha - SV[j][0][0]).days > 400: SV[j].popleft()
                while RT[j] and (r.fecha - RT[j][0][0]).days > 400: RT[j].popleft()
    except Exception: pass
P(f'rasgos calculados para {len(feat) // 2} partidos (2019+)')
# índice por (jugador, rival) → lista de fechas de torneo
idx = defaultdict(list)
for (a, b, f) in feat: idx[(a, b)].append(f)
T = pd.concat([pd.read_excel(f) for f in sorted(glob.glob(os.path.join(TD, '20*.xlsx')))], ignore_index=True)
T['Date'] = pd.to_datetime(T.Date, errors='coerce')
for c in ('WRank', 'LRank', 'B365W', 'B365L', 'PSW', 'PSL', 'AvgW', 'AvgL', 'Best of'): T[c] = pd.to_numeric(T[c], errors='coerce'); T = T.dropna(subset=['Date', 'B365W', 'B365L'])
T = T[T.Comment.astype(str).str.startswith('Compl')]
filas = []; ok = 0; rng = np.random.default_rng(7)
for r in T.itertuples():
    a, b = clave_td(r.Winner), clave_td(r.Loser)
    fs = [f for f in idx.get((a, b), []) if -2 <= (r.Date - f).days <= 16]
    x = feat[(a, b, max(fs))] if fs else None; ok += bool(fs)
    # orden aleatorio (si no, el «jugador A» sería siempre el ganador)
    gira = rng.random() < 0.5
    qa, qb = (r.B365L, r.B365W) if gira else (r.B365W, r.B365L)
    pa, pb = (r.PSL, r.PSW) if gira else (r.PSW, r.PSL)
    if not (pa > 1 and pb > 1): pa, pb = (r.AvgL, r.AvgW) if gira else (r.AvgW, r.AvgL)
    ia, ib = 1 / pa, 1 / pb; s = ia + ib
    d = dict(f=r.Date, t=r.Date.year, y=1 if gira else 0, q_A=qa, q_B=qb, p_A=ia / s, p_B=ib / s,
             X_rank=(np.log(r.LRank) - np.log(r.WRank)) * (-1 if gira else 1) if (r.WRank > 0 and r.LRank > 0) else np.nan,
             X_sup={'Hard': 0, 'Clay': 1, 'Grass': 2}.get(str(r.Surface), 3))
    for k in ('elo', 'elos', 'nj', 'sv', 'rt', 'fat', 'h2h'): d['X_' + k] = (x[k] * (-1 if gira else 1)) if x else np.nan
    filas.append(d)
X = pd.DataFrame(filas).dropna(subset=['p_A', 'q_A', 'q_B']); X = X[(X.q_A > 1) & (X.q_B > 1)]
P(f'tennis-data: {len(T)} partidos ATP con cuotas, {ok} con estadísticas del jugador ({100 * ok / len(T):.0f} %)')
feats = [c for c in X.columns if c.startswith('X_')]
Pr = predecir(X, ['A', 'B'], feats, t_min_train=2, min_train=3000, log=P, nombre='tenis ATP')
# A y B son simétricos: se juntan como «jugador»
Pr['sel'] = 'jugador'
Pr.to_pickle(OUT.replace('.json', '_pred.pkl')); X.to_pickle(OUT.replace('.json', '_X.pkl'))
res = examinar(Pr, (2022, 2023), 2024, 'tenis ATP · Bet365', log=P)
R = dict(familias=res, aprueban={k: v for k, v in res.items() if aprueba(v)}, log=LOG)
P('APRUEBAN:', list(R['aprueban']) or 'ninguna')
json.dump(R, open(OUT, 'w'), ensure_ascii=False, indent=1, default=str)

# ---- modelo final para el especialista en vivo: la misma logística (M1) entrenada con TODO el historial
from sklearn.linear_model import LogisticRegression
from motor import lg
Z = X[X.y >= 0]
F = np.column_stack([lg(Z.p_A)] + [Z[c].astype(float) for c in feats])
Fm = np.column_stack([np.nan_to_num(F), np.isnan(F).astype(float)])
m = LogisticRegression(C=0.3, max_iter=3000).fit(Fm, Z.y.values.astype(int))
# predict_proba[:,0] = gana A (y=0). En logística binaria la clase 1 es B: p(A) = 1 - sigmoide(w·x + b)
modelo = dict(rasgos=['logit_pinnacle_A'] + feats, coef=m.coef_[0].round(6).tolist(), intercepto=round(float(m.intercept_[0]), 6),
              umbral=0.06, cuota_max=4.0, ratio_max_pinnacle=1.08, entrenado_con=int(len(Z)), desde=str(Z.f.min().date()), hasta=str(Z.f.max().date()),
              nota='p(A gana) = 1 - 1/(1+exp(-(coef·[x, isnan(x)] + intercepto))), x con NaN→0')
json.dump(modelo, open(OUT.replace('.json', '_modelo.json'), 'w'), ensure_ascii=False, indent=1)
P('modelo exportado:', modelo['rasgos'])
