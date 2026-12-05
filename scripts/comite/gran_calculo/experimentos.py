"""Gran cálculo · experimentos. Para cada mercado (1X2 y más/menos 2,5) y momento (apertura = cuando salen los picks;
cierre = 1 h antes, con el once titular publicado) entrena modelos año a año (solo con temporadas anteriores) y busca
apuestas con valor contra la cuota de Bet365.
  M0 mercado: probabilidad justa de Pinnacle (o de la media) sin margen  → «valor contra Pinnacle»
  M1 logística: mercado + Elo + forma + goles + descanso + valor de plantilla (+ once titular al cierre)
  M2 árboles (gradient boosting) con los mismos datos
Tramos: ENTRENAR (temporadas anteriores, en cada paso) · ELEGIR 2017-18..2021-22 (se elige umbral y cuota máxima)
· CIEGO 2022-23..hoy (no se toca para elegir). Aprueba solo si el ciego gana con z ≥ 2 y la mayoría de temporadas en verde.
Uso: python3 -I experimentos.py D.pkl salida.json"""
import sys, json, math, itertools, warnings
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import HistGradientBoostingClassifier
warnings.filterwarnings('ignore')
D = pd.read_pickle(sys.argv[1]); OUT = sys.argv[2]
LOG = []
def P(*a):
    s = ' '.join(str(x) for x in a); LOG.append(s); print(s, flush=True)
lg = lambda p: np.log(np.clip(p, 1e-4, 1 - 1e-4) / (1 - np.clip(p, 1e-4, 1 - 1e-4)))
ELEGIR, CIEGO = (2017, 2021), 2022

def justas(*qs):
    inv = [1 / np.asarray(q, float) for q in qs]; s = sum(inv); return [i / s for i in inv]

def preparar(mom):
    X = D.copy()
    if mom == 'apertura':
        b = dict(H='B365H', D='B365D', A='B365A', O='B365>2.5', U='B365<2.5')
        rH, rD, rA = X.PSH.fillna(X.AvgH), X.PSD.fillna(X.AvgD), X.PSA.fillna(X.AvgA)
        rO, rU = X['P>2.5'].fillna(X['Avg>2.5']), X['P<2.5'].fillna(X['Avg<2.5'])
    else:
        b = dict(H='B365CH', D='B365CD', A='B365CA', O='B365C>2.5', U='B365C<2.5')
        rH, rD, rA = X.PSCH.fillna(X.AvgCH), X.PSCD.fillna(X.AvgCD), X.PSCA.fillna(X.AvgCA)
        rO, rU = X['PC>2.5'], X['PC<2.5']
    X['pH'], X['pD'], X['pA'] = justas(rH, rD, rA); X['pO'], X['pU'] = justas(rO, rU)
    X['bH'], X['bD'], X['bA'] = justas(X[b['H']], X[b['D']], X[b['A']])
    for k, c in b.items(): X['q' + k] = X[c]
    X['y'] = np.where(X.FTHG > X.FTAG, 0, np.where(X.FTHG == X.FTAG, 1, 2)); X['yo'] = (X.FTHG + X.FTAG > 2.5).astype(int)
    X['v_sq'] = np.log(X.sq_h / X.sq_a); X['v_top'] = np.log(X.top11_h / X.top11_a)
    X['xi_rh'] = np.log(X.xi_h / X.sq_h); X['xi_ra'] = np.log(X.xi_a / X.sq_a)
    X['forma_d'] = X.forma_h - X.forma_a; X['goles_m'] = (X.goles_h + X.goles_a) / 2; X['desc_d'] = X.desc_h - X.desc_a
    return X

def rasgos(mom, X, mk):
    base = ([lg(X.pH), lg(X.pA), lg(X.pD)] if mk == '1x2' else [lg(X.pO), lg(X.pH), lg(X.pA)])
    extra = [lg(X.elo_h), X.forma_d, X.goles_m, X.desc_d, X.v_sq, X.v_top]
    if mom == 'cierre': extra += [X.xi_rh, X.xi_ra]
    F = np.column_stack(base + extra).astype(float)
    return F

def ajustar(F, y, tipo, multi):
    if tipo == 'M1':
        Fm = np.nan_to_num(F); Fm = np.column_stack([Fm, np.isnan(F[:, 4:]).astype(float)])
        m = LogisticRegression(C=0.3, max_iter=2000).fit(Fm, y); return lambda G: m.predict_proba(np.column_stack([np.nan_to_num(G), np.isnan(G[:, 4:]).astype(float)]))
    m = HistGradientBoostingClassifier(max_iter=250, learning_rate=0.04, max_leaf_nodes=15, min_samples_leaf=200, l2_regularization=1.0).fit(F, y)
    return m.predict_proba

def predicciones(mom, mk):
    X = preparar(mom)
    need = ['pH', 'pD', 'pA', 'qH', 'qD', 'qA'] if mk == '1x2' else ['pO', 'pU', 'qO', 'qU', 'pH', 'pA']
    X = X.dropna(subset=need); X = X[X.ano_t >= 2012].reset_index(drop=True)
    sel = ['H', 'D', 'A'] if mk == '1x2' else ['O', 'U']
    filas = []
    for t in range(2016, int(X.ano_t.max()) + 1):
        tr, te = X[X.ano_t < t], X[X.ano_t == t]
        if len(te) == 0 or len(tr) < 5000: continue
        y = tr.y.values if mk == '1x2' else tr.yo.values
        Ft, Fe = rasgos(mom, tr, mk), rasgos(mom, te, mk)
        pr = {'M0': np.column_stack([te.pH, te.pD, te.pA]) if mk == '1x2' else np.column_stack([te.pU, te.pO])}
        for tipo in ('M1', 'M2'): pr[tipo] = ajustar(Ft, y, tipo, mk == '1x2')(Fe)
        for j, s in enumerate(sel):
            q = te['q' + s].values
            gana = (te.y.values == j) if mk == '1x2' else (te.yo.values == (1 if s == 'O' else 0))
            for tipo, p in pr.items():
                pj = p[:, j] if mk == '1x2' else p[:, 1 if s == 'O' else 0]
                filas.append(pd.DataFrame({'mom': mom, 'mk': mk, 'sel': s, 'modelo': tipo, 'ano_t': t, 'f': te.f.values, 'div': te.Div.values,
                                           'q': q, 'p': pj, 'ev': pj * q - 1, 'gana': gana.astype(int)}))
        P(f'  {mom} {mk} temporada {t}-{t + 1}: entreno {len(tr)}, prueba {len(te)}')
    return pd.concat(filas, ignore_index=True)

def stats(b):
    if len(b) == 0: return dict(n=0)
    r = np.where(b.gana == 1, b.q - 1, -1.0); roi = r.mean(); sd = r.std(ddof=1) if len(r) > 1 else 1
    dia = pd.Series(r).groupby(pd.to_datetime(b.f).dt.date.values).sum()
    tmp = pd.Series(r).groupby(b.ano_t.values).sum()
    return dict(n=int(len(r)), roi=round(100 * roi, 2), z=round(roi / sd * math.sqrt(len(r)), 2), cuota=round(b.q.mean(), 2),
                acierto=round(100 * b.gana.mean(), 1), dias_verdes=round(100 * (dia > 0).mean(), 1), dias=int(len(dia)),
                temporadas_verdes=f'{int((tmp > 0).sum())}/{len(tmp)}', beneficio_100=int(round(100 * r.sum())))

R = {'familias': {}, 'valor_por_temporada': {}}
U = [0.0, 0.02, 0.04, 0.06, 0.08, 0.10, 0.15]; CM = [2.5, 4, 7, 15]
todo = []
for mom in ('apertura', 'cierre'):
    for mk in ('1x2', 'ou'):
        P(f'== {mom} · {mk}')
        Pr = predicciones(mom, mk); todo.append(Pr)
        for (sel, mod), g in Pr.groupby(['sel', 'modelo']):
            el = g[(g.ano_t >= ELEGIR[0]) & (g.ano_t <= ELEGIR[1])]; ci = g[g.ano_t >= CIEGO]
            mejores = []
            for u, cm in itertools.product(U, CM):
                s = stats(el[(el.ev >= u) & (el.q <= cm)])
                if s['n'] >= 150: mejores.append((s['z'], u, cm, s))
            if not mejores: continue
            z, u, cm, se = max(mejores, key=lambda x: x[0])
            sc = stats(ci[(ci.ev >= u) & (ci.q <= cm)])
            clave = f'{mom}|{mk}|{sel}|{mod}'
            R['familias'][clave] = dict(umbral=u, cuota_max=cm, elegir=se, ciego=sc)
            P(f'  {clave:28s} EV≥{u:.2f} cuota≤{cm:<4} elegir ROI {se["roi"]:+.1f}% z {se["z"]:+.2f} n={se["n"]} → CIEGO ROI {sc.get("roi", 0):+.1f}% z {sc.get("z", 0):+.2f} n={sc["n"]} días verdes {sc.get("dias_verdes", 0)}% temporadas {sc.get("temporadas_verdes", "-")}')
        if mk == '1x2':   # la regla del especialista «valor contra Pinnacle», temporada a temporada
            v = Pr[(Pr.modelo == 'M0') & (Pr.sel != 'D') & (Pr.ev >= 0.07) & (Pr.q <= 7)]
            R['valor_por_temporada'][mom] = {int(t): stats(g) for t, g in v.groupby('ano_t')}
            P(f'  valor ≥7 % (local/visitante) por temporada, {mom}: ' + ' · '.join(f'{t}: {s["roi"]:+.1f}% n={s["n"]}' for t, s in R['valor_por_temporada'][mom].items()))

aprueban = {k: v for k, v in R['familias'].items() if v['ciego'].get('n', 0) >= 100 and v['ciego'].get('z', 0) >= 2 and v['elegir']['z'] >= 1.5
            and int(v['ciego']['temporadas_verdes'].split('/')[0]) * 2 > int(v['ciego']['temporadas_verdes'].split('/')[1])}
R['aprueban'] = aprueban
P('\nAPRUEBAN (elegir z ≥ 1,5 · ciego z ≥ 2, n ≥ 100, mayoría de temporadas en verde):')
for k, v in aprueban.items(): P(f'  {k}: {v}')
if not aprueban: P('  Ninguna.')
pd.concat(todo, ignore_index=True).to_pickle(OUT.replace('.json', '_pred.pkl'))
R['log'] = LOG; json.dump(R, open(OUT, 'w'), ensure_ascii=False, indent=1, default=str)
