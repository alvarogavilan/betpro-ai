"""Cálculo total de la cartera (5/12/2026): TODAS las estrategias con libro a ciegas, TODAS las combinaciones y TODOS
los repartos de importe. 100 € por apuesta como base.
Estrategias: las 13 del comité (metodo/resultados/ledger.csv.gz), empates gratis, directo 1ª parte, y las dos nuevas
del gran cálculo: valor contra Pinnacle y tenis ATP.
Ventaja de cada una: encogimiento bayesiano (metodo/bayes.py, spike-and-slab con penalización por búsqueda múltiple).
Para cada combinación: resultado real a ciegas y Monte Carlo con la ventaja encogida (P mes verde, P año verde,
días verdes, peor bache). Después, para las mejores, todos los pesos {0,5 · 1 · 1,5 · 2} por estrategia.
Uso: python3 -I calculo_total.py <futbol_pred.pkl> <tenis_pred.pkl> <salida.json>"""
import sys, os, json, itertools, math
import numpy as np, pandas as pd
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE, 'metodo'))
from bayes import edge_estrategia, tau_momentos, evidencia
FUT, TEN, OUT = sys.argv[1:4]
A, B = pd.Timestamp('2025-08-01'), pd.Timestamp('2026-11-30')
LOG = []
def P(*a):
    s = ' '.join(str(x) for x in a); LOG.append(s); print(s, flush=True)

L = pd.read_csv(os.path.join(BASE, 'metodo/resultados/ledger.csv.gz'), parse_dates=['fecha']); L = L[L.fase == 'ciego']
G = pd.read_csv(os.path.join(BASE, 'sin_api/libro_ciego_empates_lgb.csv'), parse_dates=['fecha'])
G = pd.DataFrame(dict(fecha=G.fecha, deporte='Fútbol', estrategia='GRATIS_EMPATE', cuota=G.cuota_b365_apertura, gano=(G.resultado == 'ganada').astype(int),
                      pnl=G.pnl_eur / 100, ev=G.valor, ev_tipo='valor_vs_cierre_sharp', clave=G.partido + G.fecha.astype(str), fase='ciego'))
T1 = pd.read_csv(os.path.join(BASE, 'fiera/libro_1T_2goles_test.csv'), parse_dates=['fecha'])
T1 = pd.DataFrame(dict(fecha=T1.fecha, deporte='Fútbol', estrategia='P1T_2GOLES', cuota=T1.cuota_liga, gano=T1.y, pnl=T1.pnl_liga, ev=T1.val_liga,
                       ev_tipo='cuota_x_prob_cierre', clave=T1.clave, fase='ciego'))
F = pd.read_pickle(FUT)
V = F[(F.mom == 'apertura') & (F.mk == '1x2') & (F.modelo == 'M0') & (F.sel != 'D') & (F.ev >= 0.07) & (F.q <= 7) & (F.ano_t >= 2016)]
V = pd.DataFrame(dict(fecha=pd.to_datetime(V.f), deporte='Fútbol', estrategia='VALOR_PINN', cuota=V.q, gano=V.gana, pnl=np.where(V.gana == 1, V.q - 1, -1.0),
                      ev=V.ev, ev_tipo='valor_vs_cierre_sharp', clave='V' + V['div'] + V.f.astype(str) + V.sel, fase='ciego'))
TP = pd.read_pickle(TEN); m1 = TP[TP.modelo == 'M1'].reset_index(drop=True); m1['pref'] = TP[TP.modelo == 'M0'].p.values
TA = m1[(m1.t >= 2024) & (m1.ev >= 0.06) & (m1.q <= 4) & (1.06 / m1.p * m1.pref <= 1.08)]
TA = pd.DataFrame(dict(fecha=pd.to_datetime(TA.f), deporte='Tenis', estrategia='TENIS_ATP', cuota=TA.q, gano=TA.gana, pnl=np.where(TA.gana == 1, TA.q - 1, -1.0),
                       ev=TA.ev, ev_tipo='cuota_x_prob_cierre', clave='T' + TA.f.astype(str) + TA.p.round(5).astype(str), fase='ciego'))
TODO = pd.concat([L, G, T1, V, TA], ignore_index=True)
# configuraciones probadas en cada línea de investigación (penaliza la búsqueda múltiple)
H = {'VALOR_PINN': 840, 'TENIS_ATP': 1100, 'P1T_2GOLES': 300, 'GRATIS_EMPATE': 400}
xs, ses = [], []
for s, b in TODO.groupby('estrategia'):
    e = evidencia(b); xs.append(e['roi']); ses.append(e['se_roi'])
tau = tau_momentos(xs, ses); P(f'tau (dispersión real de ventajas entre estrategias) = {100 * tau:.2f} %')
EDGE = {}; FICHA = {}
for s, b in TODO.groupby('estrategia'):
    # en las dos nuevas el «EV» es la propia condición de entrada (no un CLV medido): solo cuenta el resultado real
    e = edge_estrategia(b, H.get(s, 400), tau=tau, usar_ev=s not in ('VALOR_PINN', 'TENIS_ATP')); EDGE[s] = e.get('media', e.get('edge', 0))
    FICHA[s] = dict(n=len(b), roi_real=round(100 * b.pnl.mean(), 2), ventaja_encogida=round(100 * EDGE[s], 2), p_real=round(e.get('p_real', 0), 3),
                    cuota=round(b.cuota.mean(), 2), desde=str(b.fecha.min().date()), hasta=str(b.fecha.max().date()))
    P(f'  {s:14s} n={len(b):5d} ROI real {100 * b.pnl.mean():+6.2f} % → ventaja encogida {100 * EDGE[s]:+.2f} % (P real {e.get("p_real", 0):.2f})')

# ventana común; el tenis (cuotas hasta mar-2026) se completa con el mismo calendario de 2024 desplazado 2 años (solo frecuencia)
W = TODO[(TODO.fecha >= A) & (TODO.fecha <= B)].copy(); W['real'] = True
falta = TODO[(TODO.estrategia == 'TENIS_ATP') & (TODO.fecha >= '2024-04-01') & (TODO.fecha <= '2024-11-30')].copy()
falta['fecha'] = falta.fecha + pd.DateOffset(years=2); falta['real'] = False; falta['clave'] = falta.clave + 'x'
W = pd.concat([W, falta[falta.fecha > W[W.estrategia == 'TENIS_ATP'].fecha.max()]], ignore_index=True)
W = W.sort_values('ev', ascending=False).drop_duplicates(['clave']).reset_index(drop=True)
dias = pd.date_range(A, B); D = len(dias); di = {d: i for i, d in enumerate(dias)}
mes = dias.to_period('M'); MU = sorted(set(mes)); MI = np.array([MU.index(x) for x in mes])
EST = sorted(W.estrategia.unique()); P('estrategias en la ventana:', ', '.join(f'{s} ({(W.estrategia == s).sum()})' for s in EST))
IX = W.fecha.dt.normalize().map(di).values; CU = W.cuota.values; PNL = W.pnl.values * 100; RE = W.real.values
ED = W.estrategia.map(EDGE).fillna(0).values; ES = W.estrategia.values
rng = np.random.default_rng(11)
VIVO = {'NBA2_K2', 'GRATIS_EMPATE', 'P1T_2GOLES', 'VALOR_PINN', 'TENIS_ATP'}   # las que el sistema puede mandar hoy
def medir(peso, sims=400):
    w = np.array([peso.get(s, 0.0) for s in ES]); r = np.flatnonzero(w > 0)
    if len(r) == 0: return None
    ix, cu, ww = IX[r], CU[r], w[r]; p = np.clip((1 + ED[r]) / cu, 0.001, 0.99)
    real = np.bincount(ix[RE[r]], (PNL[r] * ww)[RE[r]], D); act = np.bincount(ix, minlength=D) > 0
    Wn = rng.random((sims, len(r))) < p; pnl = np.where(Wn, (cu - 1) * 100, -100.0) * ww
    Dm = np.zeros((sims, D)); np.add.at(Dm, (np.repeat(np.arange(sims), len(r)), np.tile(ix, sims)), pnl.ravel())
    Mm = np.stack([Dm[:, MI == k].sum(1) for k in range(len(MU))], 1); tot = Dm.sum(1); cum = np.cumsum(Dm, 1)
    bache = np.median((np.maximum.accumulate(cum, 1) - cum).max(1)); esp = float((ED[r] * 100 * ww).sum())
    return dict(apuestas=int(len(r)), apostado=int(round(100 * ww.sum())), real=int(round(real.sum())), esperado=int(round(esp)),
                rend_esperado=round(100 * esp / (100 * ww.sum()), 2), dias_con=round(100 * act.mean(), 1),
                dias_verdes=round(100 * float((Dm[:, act] > 0).mean()), 1), p_mes_verde=round(100 * float((Mm > 0).mean()), 1),
                meses_verdes=round(float((Mm > 0).sum(1).mean()), 1), meses=len(MU), p_periodo_verde=round(100 * float((tot > 0).mean()), 1),
                p5=int(np.percentile(tot, 5)), p50=int(np.percentile(tot, 50)), p95=int(np.percentile(tot, 95)), bache=int(bache))

from scipy.stats import norm
def rapido(peso):
    """Versión analítica (normal) para barrer todas las combinaciones: media y varianza exactas de la suma de apuestas."""
    w = np.array([peso.get(s, 0.0) for s in ES]); r = np.flatnonzero(w > 0)
    ix, cu, ww = IX[r], CU[r], w[r]; p = np.clip((1 + ED[r]) / cu, 0.001, 0.99)
    mu = ED[r] * 100 * ww; var = (cu * 100 * ww) ** 2 * p * (1 - p)
    mm = np.bincount(MI[ix], mu, len(MU)); vm = np.bincount(MI[ix], var, len(MU))
    act = np.bincount(ix, minlength=D) > 0; real = np.bincount(ix[RE[r]], (PNL[r] * ww)[RE[r]], D)
    pm = norm.cdf(mm / np.sqrt(np.maximum(vm, 1e-9)))
    return dict(apuestas=int(len(r)), apostado=int(round(100 * ww.sum())), real=int(round(real.sum())), esperado=int(round(mu.sum())),
                rend_esperado=round(100 * mu.sum() / (100 * ww.sum()), 2), dias_con=round(100 * act.mean(), 1),
                p_mes_verde=round(100 * float(pm.mean()), 1), meses_verdes=round(float(pm.sum()), 1), meses=len(MU),
                p_periodo_verde=round(100 * float(norm.cdf(mu.sum() / math.sqrt(var.sum()))), 1),
                p5=int(mu.sum() - 1.645 * math.sqrt(var.sum())), p95=int(mu.sum() + 1.645 * math.sqrt(var.sum())))

# 1) TODAS las combinaciones (sí/no de cada estrategia; NBA2 y NHL con variantes excluyentes)
GR = [['', 'NBA2_K1', 'NBA2_K2', 'NBA2_K3'], ['', 'NBA1'], ['', 'NHL_R1', 'NHL_R2', 'NHL_R3'], ['', 'F_EMPATE', 'GRATIS_EMPATE', 'F_EMPATE+GRATIS_EMPATE'],
      ['', 'F_R'], ['', 'F_AH'], ['', 'F_FAV'], ['', 'TENIS_CLV'], ['', 'ESPORTS_ELO'], ['', 'P1T_2GOLES'], ['', 'VALOR_PINN'], ['', 'TENIS_ATP']]
filas = []
for ch in itertools.product(*GR):
    comb = [x for c in ch for x in c.split('+') if x]
    if not comb: continue
    m = rapido({s: 1.0 for s in comb})
    filas.append(dict(comb='+'.join(comb), k=len(comb), vivo=all(s in VIVO for s in comb), **m))
C = pd.DataFrame(filas); P(f'\n1) {len(C)} combinaciones medidas (cálculo exacto de media y varianza)')
def mejores(df, n=8):
    return df.sort_values(['p_periodo_verde', 'esperado'], ascending=False).head(n)
for t, df in (('todas', C), ('implementables hoy', C[C.vivo])):
    P(f'  mejores ({t}) por P(periodo verde) y beneficio esperado:')
    for r in mejores(df).itertuples(): P(f'    {r.comb:70s} {r.apuestas:5d} ap · esp {r.esperado:+6d} € ({r.rend_esperado:+.2f} %) · P mes verde {r.p_mes_verde} % · P 16 meses verde {r.p_periodo_verde} % · días con apuesta {r.dias_con} %')
# 2) repartos de importe para las mejores implementables y las mejores en general
top = list(dict.fromkeys(list(mejores(C[C.vivo], 6).comb) + list(mejores(C, 4).comb)))
REP = []
for comb in top:
    est = comb.split('+')
    for pesos in itertools.product([0.5, 1, 1.5, 2], repeat=len(est)):
        if len(est) > 6 and len(set(pesos)) > 2: continue   # acota la explosión combinatoria
        m = rapido(dict(zip(est, pesos))); REP.append(dict(comb=comb, pesos=dict(zip(est, pesos)), vivo=all(s in VIVO for s in est), **m))
R = pd.DataFrame(REP); P(f'\n2) {len(R)} repartos de importe medidos (cálculo exacto)')
# criterio: máximo beneficio esperado con P(16 meses en verde) ≥ 90 % y bache mediano ≤ 3.000 €
# los 40 mejores repartos pasan además por Monte Carlo (días verdes y bache)
R = R.sort_values(['p_periodo_verde', 'esperado'], ascending=False).reset_index(drop=True)
for i in list(R.head(25).index) + list(R.sort_values('esperado', ascending=False).head(15).index):
    for k, v in medir(R.at[i, 'pesos'], sims=400).items(): R.at[i, k] = v
ok = R[(R.p_periodo_verde >= 90) & (R.bache.fillna(1e9) <= 3000)]
elig = (ok if len(ok) else R).sort_values('esperado', ascending=False)
FIN = {}
for t, df in (('implementable', elig[elig.vivo]), ('teórica (con estrategias sin fuente diaria)', elig)):
    if len(df): r = df.iloc[0]; FIN[t] = dict(r); P(f'  CARTERA {t}: {r.comb} pesos {r.pesos} → esp {r.esperado} € · P verde {r.p_periodo_verde} % · P mes verde {r.p_mes_verde} % · días verdes {r.dias_verdes} % · bache {r.bache} € · real {r.real} €')
# 3) reparto óptimo de lo que se puede mandar hoy: todos los pesos {0 · 0,5 · 1 · 1,5 · 2} para cada estrategia viva
#    criterio: la mayor probabilidad de acabar en verde sin bajar del beneficio esperado de la cartera actual
VV = sorted(VIVO); act0 = rapido({s: 1.0 for s in VIVO}); G3 = []
for pesos in itertools.product([0, 0.5, 1, 1.5, 2], repeat=len(VV)):
    if not any(pesos): continue
    m = rapido(dict(zip(VV, pesos))); G3.append(dict(pesos=dict(zip(VV, pesos)), **m))
G3 = pd.DataFrame(G3); P(f'\n3) {len(G3)} repartos de las estrategias vivas')
cand = G3[G3.esperado >= act0['esperado']].sort_values(['p_periodo_verde', 'esperado'], ascending=False)
mejor = cand.iloc[0]; mc_m = medir(mejor.pesos, sims=800)
P(f'  ÓPTIMO: {mejor.pesos} → {mc_m}')
FIN['optimo_vivo'] = dict(pesos=mejor.pesos, **mc_m)
for r in cand.head(8).itertuples(): P(f'    {r.pesos} esp {r.esperado} € · P verde {r.p_periodo_verde} % · P mes verde {r.p_mes_verde} % · apostado {r.apostado} €')
# comparación con la cartera actual (todo a 100 €)
act = medir({s: 1.0 for s in VIVO}, sims=800); P(f'  ACTUAL (todo lo vivo a 100 €): {act}')
FIN['actual'] = act
json.dump(dict(fichas=FICHA, tau=tau, combinaciones=C.sort_values('esperado', ascending=False).head(300).to_dict('records'),
               repartos=R.sort_values('esperado', ascending=False).head(300).to_dict('records'), final=FIN, log=LOG), open(OUT, 'w'), ensure_ascii=False, indent=1, default=str)
for pz in ({'P1T_2GOLES': 1.5, 'NBA2_K2': 0.5, 'TENIS_ATP': 0.5, 'GRATIS_EMPATE': 0.5, 'VALOR_PINN': 0.5},
           {'P1T_2GOLES': 1.5, 'NBA2_K2': 0.5, 'TENIS_ATP': 0.5, 'GRATIS_EMPATE': 0.25, 'VALOR_PINN': 0.25},
           {'P1T_2GOLES': 1.5, 'NBA2_K2': 0.5, 'TENIS_ATP': 0.5}):
    P('  variante', pz, rapido(pz))
