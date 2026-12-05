"""Árbitro final: entre TODOS los picks de TODOS los especialistas (fútbol, NBA, NHL, tenis, esports, directo, empates, valor),
¿se pueden mandar menos y mejores? Un meta-modelo aprende, solo con picks anteriores (walk-forward por trimestres), qué picks
ganan de verdad más de lo que dice su cuota: especialista, mercado, cuota, valor estimado, cuántos picks hay ese día y su puesto.
Políticas: todos · solo valor del árbitro ≥ u · los mejores X % del día · solo probabilidad alta (≥ p).
Se elige la política en la 1.ª mitad del periodo a ciegas y se examina UNA vez en la 2.ª mitad.
Además: estudio de los fallos (¿qué tienen en común los picks que pierden, más allá de la cuota?).
Uso: python3 -I arbitro.py <futbol_pred.pkl> <tenis_pred.pkl> <salida.json>"""
import sys, os, json, math, itertools
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
AQUI = os.path.dirname(os.path.abspath(__file__)); BASE = os.path.dirname(AQUI)
OUT = sys.argv[3]; SIMPLE = os.environ.get('ARBITRO_SIMPLE') == '1'; MODELO = os.environ.get('ARBITRO_MODELO', 'log')  # sin rasgos del día (para usarlo en vivo)
# cargar los mismos libros que el cálculo total (todas las estrategias, fase pre + ciego)
src = open(os.path.join(BASE, 'calculo_total/calculo_total.py')).read()
src = src.split("# configuraciones probadas")[0].replace("L = L[L.fase == 'ciego']", "")
src = src.replace("__file__", repr(os.path.join(BASE, 'calculo_total/calculo_total.py')))
SALIDA = OUT
sys.argv = ['x', sys.argv[1], sys.argv[2], '/dev/null']; exec(src)
OUT = SALIDA  # el cálculo total redefine OUT
LOG = []
def P(*a):
    s = ' '.join(str(x) for x in a); LOG.append(s); print(s, flush=True)
T = TODO.copy()
T['mercado'] = T.get('mercado', pd.Series(index=T.index, dtype=object)).fillna(T.estrategia)
T = T.dropna(subset=['cuota', 'gano']); T = T[(T.cuota > 1.01) & (T.cuota < 30)]
T['ev'] = pd.to_numeric(T.ev, errors='coerce').fillna(0).clip(-0.5, 1)
# CORRECCIÓN 5/12/2026: en algunos libros el «valor» se calculó con la cuota/línea de CIERRE (se conoce después de apostar).
# El árbitro no puede usarlo: para esos especialistas el valor se pone a 0 (solo cuenta especialista + cuota), igual que en vivo
# no se le da al árbitro información del cierre.
FUGA = {'clv_linea_a_prob', 'cuota_x_prob_cierre_sintetica', 'clv_implicito'}  # (TENIS_CLV también usa el cierre: no se envía en vivo, se anula igual)
T.loc[T.estrategia == 'TENIS_CLV', 'ev_tipo'] = 'clv_implicito'
T['fuga'] = T.ev_tipo.isin(FUGA) if 'ev_tipo' in T else False
P('correlación valor–acierto por especialista (alta = el valor sabe el resultado):\n' + T.groupby('estrategia').apply(lambda g: round(float(g.ev.corr(g.gano)), 3), include_groups=False).to_string())
T.loc[T.fuga, 'ev'] = 0.0
P(f'especialistas con valor de cierre (anulado): {sorted(T[T.fuga].estrategia.unique())}')
T = T.sort_values(['fecha', 'ev'], ascending=[True, False]).drop_duplicates('clave').reset_index(drop=True)
T['dia'] = T.fecha.dt.normalize()
T['n_dia'] = T.groupby('dia').clave.transform('size'); T['puesto'] = T.groupby('dia').ev.rank(ascending=False, method='first')
T['pct_dia'] = (T.puesto - 1) / T.n_dia
T['imp'] = 1 / T.cuota
P(f'picks: {len(T)} · {T.estrategia.nunique()} especialistas · {T.fecha.min().date()}..{T.fecha.max().date()}')
P(T.groupby('estrategia').agg(n=('gano', 'size'), acierto=('gano', 'mean'), cuota=('cuota', 'mean'), roi=('pnl', 'mean')).round(3).to_string())
EST = sorted(T.estrategia.unique())
lg = lambda p: np.log(np.clip(p, 1e-3, 1 - 1e-3) / (1 - np.clip(p, 1e-3, 1 - 1e-3)))
def X(d):
    cols = [lg(d.imp), d.ev, np.log(d.cuota)] + ([] if SIMPLE else [np.log(d.n_dia), d.pct_dia])
    for e in EST: cols += [(d.estrategia == e).astype(float), (d.estrategia == e) * lg(d.imp), (d.estrategia == e) * d.ev]
    return np.column_stack(cols)
# walk-forward por trimestres desde 2023
T['tri'] = T.fecha.dt.to_period('Q'); T['p_arb'] = np.nan
for q in sorted(T.tri.unique()):
    if q < pd.Period('2023Q1'): continue
    tr, te = T[T.tri < q], T.tri == q
    if len(tr) < 3000 or te.sum() == 0: continue
    if MODELO == 'gb':  # árbol potenciado sobre el residuo del logístico (aprende interacciones: especialista × cuota × valor)
        from sklearn.ensemble import HistGradientBoostingClassifier
        Xg = lambda d: np.column_stack([lg(d.imp), d.ev, np.log(d.cuota), d.estrategia.map({e: i for i, e in enumerate(EST)}).values])
        m = HistGradientBoostingClassifier(max_iter=200, learning_rate=0.04, max_leaf_nodes=15, min_samples_leaf=200, l2_regularization=1.0,
                                           categorical_features=[3], random_state=0).fit(Xg(tr), tr.gano.astype(int))
        pg = m.predict_proba(Xg(T[te]))[:, 1]
        ml = LogisticRegression(C=0.2, max_iter=4000).fit(X(tr), tr.gano.astype(int)); pl = ml.predict_proba(X(T[te]))[:, 1]
        T.loc[te, 'p_arb'] = 0.5 * pg + 0.5 * pl  # mezcla: más estable que cualquiera de los dos solos
    else:
        m = LogisticRegression(C=0.2, max_iter=4000).fit(X(tr), tr.gano.astype(int))
        T.loc[te, 'p_arb'] = m.predict_proba(X(T[te]))[:, 1]
T['ev_arb'] = T.p_arb * T.cuota - 1
E = T[(T.fecha >= '2025-01-01') & T.p_arb.notna()].copy()
mitad = E.fecha.quantile(0.5); E['fase'] = np.where(E.fecha < mitad, 'elegir', 'ciego')
P(f'\nperiodo de examen: {E.fecha.min().date()}..{E.fecha.max().date()} · elegir hasta {mitad.date()} · ciego después · picks {E.fase.value_counts().to_dict()}')
def st(b):
    if len(b) == 0: return dict(n=0)
    r = np.where(b.gano == 1, b.cuota - 1, -1.0); dia = pd.Series(r).groupby(b.dia.values).sum()
    dias_tot = (b.fecha.max() - b.fecha.min()).days + 1
    return dict(n=int(len(r)), por_dia=round(len(r) / max(1, dias_tot), 2), acierto=round(100 * float(b.gano.mean()), 1), cuota=round(float(b.cuota.mean()), 2),
                roi=round(100 * r.mean(), 2), z=round(r.mean() / (r.std(ddof=1) or 1) * math.sqrt(len(r)), 2), beneficio_100=int(round(100 * r.sum())),
                dias_verdes=round(100 * float((dia > 0).mean()), 1))
POL = {'todos': lambda d: d.ev_arb > -9}
for u in (0, 0.02, 0.04, 0.06, 0.08, 0.10, 0.15): POL[f'valor árbitro ≥ {u}'] = (lambda u: lambda d: d.ev_arb >= u)(u)
for x in (0.25, 0.33, 0.5): POL[f'mejor {int(100 * x)} % del día'] = (lambda x: lambda d: d.groupby('dia').ev_arb.rank(ascending=False, pct=True) <= x)(x)
for p in (0.5, 0.6, 0.7): POL[f'prob. ≥ {p}'] = (lambda p: lambda d: d.p_arb >= p)(p)
for p, u in itertools.product((0.5, 0.6), (0.02, 0.05)): POL[f'prob. ≥ {p} y valor ≥ {u}'] = (lambda p, u: lambda d: (d.p_arb >= p) & (d.ev_arb >= u))(p, u)
R = {}
P(f"\n{'política':32s} | {'ELEGIR':^46s} | {'CIEGO':^46s}")
for k, f in POL.items():
    a, b = E[E.fase == 'elegir'], E[E.fase == 'ciego']
    sa, sb = st(a[f(a)]), st(b[f(b)]); R[k] = dict(elegir=sa, ciego=sb)
    fm = lambda s: f"{s.get('por_dia', 0):5.2f}/día ac {s.get('acierto', 0):5.1f}% ROI {s.get('roi', 0):+6.1f}% {s.get('beneficio_100', 0):+7d}€"
    P(f'{k:32s} | {fm(sa)} | {fm(sb)}')
# elegir la política por beneficio en ELEGIR con z ≥ 1 y examinarla en ciego
cand = [(k, v) for k, v in R.items() if v['elegir'].get('z', 0) >= 1]
mejor = max(cand, key=lambda kv: kv[1]['elegir'].get('beneficio_100', -1e9)) if cand else ('todos', R['todos'])
P(f"\nELEGIDA en la 1.ª mitad: «{mejor[0]}» → CIEGO: {mejor[1]['ciego']}")
P(f"Comparación en CIEGO con mandar todo: {R['todos']['ciego']}")
# fallos: ¿qué distingue a los que pierden más allá de la cuota? (residuo del árbitro por rasgo, en todo el periodo a ciegas)
E['res'] = E.gano - E.p_arb
P('\nEstudio de fallos (gana real − esperado por el árbitro, en puntos; positivo = gana más de lo esperado):')
for col, bins in (('cuota', [1, 1.5, 1.8, 2.2, 3, 5, 30]), ('n_dia', [0, 3, 6, 10, 20, 1000]), ('pct_dia', [-0.01, 0.25, 0.5, 0.75, 1.01])):
    g = E.groupby(pd.cut(E[col], bins), observed=True).agg(n=('res', 'size'), residuo_pp=('res', lambda x: round(100 * x.mean(), 2)), acierto=('gano', 'mean'))
    P(f'  por {col}:\n' + g.round(3).to_string())
g = E.groupby('estrategia').agg(n=('res', 'size'), residuo_pp=('res', lambda x: round(100 * x.mean(), 2)), acierto=('gano', 'mean'), roi=('pnl', 'mean'))
P('  por especialista:\n' + g.round(3).to_string())
json.dump(dict(politicas=R, elegida=mejor[0], log=LOG), open(OUT, 'w'), ensure_ascii=False, indent=1, default=str)
if MODELO == 'gb':  # modelo final con todo el histórico, exportado como tabla cuota × valor por especialista (el JS interpola)
    from sklearn.ensemble import HistGradientBoostingClassifier
    Xg = lambda d: np.column_stack([lg(d.imp), d.ev, np.log(d.cuota), d.estrategia.map({e: i for i, e in enumerate(EST)}).values])
    gb = HistGradientBoostingClassifier(max_iter=200, learning_rate=0.04, max_leaf_nodes=15, min_samples_leaf=200, l2_regularization=1.0,
                                        categorical_features=[3], random_state=0).fit(Xg(T), T.gano.astype(int))
    lo_ = LogisticRegression(C=0.2, max_iter=4000).fit(X(T), T.gano.astype(int))
    QS = [round(x, 3) for x in np.exp(np.linspace(np.log(1.2), np.log(10), 40))]; VS = [round(x, 3) for x in np.linspace(-0.2, 0.6, 33)]
    tab = dict(cuotas=QS, valores=VS, est={})
    for e in ['P1T_2GOLES', 'GRATIS_EMPATE', 'NBA2_K2', 'TENIS_ATP', 'ESPORTS_ELO', 'VALOR_PINN']:
        g = pd.DataFrame([(q, v) for q in QS for v in VS], columns=['cuota', 'ev']); g['imp'] = 1 / g.cuota; g['estrategia'] = e
        g['n_dia'] = 5; g['pct_dia'] = 0.5
        p = 0.5 * gb.predict_proba(Xg(g))[:, 1] + 0.5 * lo_.predict_proba(X(g))[:, 1]
        tab['est'][e] = [[round(float(x), 4) for x in p[i * len(VS):(i + 1) * len(VS)]] for i in range(len(QS))]
    json.dump(tab, open(os.path.join(AQUI, 'tabla_gb.json'), 'w')); P('tabla del árbitro potenciado guardada')
if SIMPLE:  # coeficientes finales (todo el histórico) para el envío diario
    m = LogisticRegression(C=0.2, max_iter=4000).fit(X(T), T.gano.astype(int)); w = m.coef_[0]
    co = dict(intercepto=float(m.intercept_[0]), logit_imp=float(w[0]), ev=float(w[1]), log_cuota=float(w[2]), est={})
    for i, e in enumerate(EST): co['est'][e] = [float(x) for x in w[3 + 3 * i: 6 + 3 * i]]
    json.dump(co, open(os.path.join(AQUI, 'coeficientes.json'), 'w'), indent=1); P('coeficientes guardados')
E[['fecha', 'estrategia', 'cuota', 'gano', 'p_arb', 'ev_arb', 'fase']].to_csv(OUT.replace('.json', '_libro.csv'), index=False)
