"""Ideas estructurales nuevas del barrido (22/12/2026), baratas de probar con datos ya descargados:
 A) MLB, dobles jornadas (doubleheader): 2.º partido (bullpens gastados, alineaciones de suplentes) → más / menos; 1.er partido.
    Datos: StatsAPI 2010-2026 (rama mlb-fisico-datos: dh, gn, entradas previstas) + cierre SBRO 2010-21 / ESPN 2019-26 con cuota real.
 B) NHL y NBA, vuelta de un parón largo (los DOS equipos con ≥4/5/7 días sin jugar: parón de Navidad, All-Star, Juegos) → menos
    («óxido») / más. Datos: SBR NHL 2007-22 (cuota real del total) y NBA 2007-23 (−110).
Fases por fecha 50/25/25 en cada familia; aprobación: ENTRENO y ELEGIR z > 1, CIEGO ROI > 0, z > 1,65, n ≥ 80.
Uso: python3 -I estructural_rapido.py <dir mlb-fisico-datos> <dir sbr_mlb (AAAA.xlsx)> <dir sbr_html>"""
import sys, os, math
import numpy as np, pandas as pd
AQ = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(AQ, '..', 'mlb_fisico')); sys.path.insert(0, os.path.join(AQ, '..', 'sobrerreaccion'))
import base_mlb as BM, datos as S
MD, SM, HT = sys.argv[1:4]
FAM, VAR, PASA, APR = [0], [0], [], []


def zr(x):
    x = np.asarray(x, float); x = x[~np.isnan(x)]; n = len(x)
    if n < 30: return n, float('nan'), 0.
    return n, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(n)


t = lambda r: f'{r[1]:+6.1f}% n{r[0]:5d} z{r[2]:+.2f}'


def familia(nombre, D, variantes):
    FAM[0] += 1; VAR[0] += len(variantes); res = []
    for et, m, col in variantes:
        X = D[m]; c1, c2 = X.fecha.quantile(.5), X.fecha.quantile(.75)
        f = np.where(X.fecha < c1, 'E', np.where(X.fecha < c2, 'L', 'C'))
        res.append((et, *[zr(X[col].values[f == k]) for k in 'ELC']))
    print(f'\n== {nombre}')
    for et, e, l, c in res: print(f'   {et:40s} ENTRENO {t(e)} | ELEGIR {t(l)} | CIEGO {t(c)}')
    ok = [x for x in res if x[1][2] > 1 and x[2][2] > 1]
    if not ok: print('   → ninguna pasa ENTRENO+ELEGIR'); return
    et, e, l, c = max(ok, key=lambda x: x[2][2]); PASA.append(nombre); a = c[1] > 0 and c[2] > 1.65 and c[0] >= 80
    print(('   ✅ APRUEBA ' if a else '   ✗ elegida, falla a ciegas: ') + f'«{et}» CIEGO {t(c)}')
    if a: APR.append((nombre, et, round(c[1], 1), c[0], round(c[2], 2)))


# ---------------- A) MLB dobles jornadas
J, B, E = BM.construir(MD, SM)
J = BM.unir_lineas(J, SM, MD)
J = J[J.linea.notna() & J.c_mas.notna() & J.c_menos.notna()].copy()
J['fecha'] = pd.to_datetime(J.fecha)
J['p_mas'] = np.where(J.runs > J.linea, J.c_mas - 1, np.where(J.runs < J.linea, -1., 0.))
J['p_menos'] = np.where(J.runs < J.linea, J.c_menos - 1, np.where(J.runs > J.linea, -1., 0.))
nueve = J.sched_ent.fillna(9) == 9
print(f'MLB con línea y cuota real: {len(J)} · dobles jornadas (9 entradas): 1.º {((J.dh != "N") & (J.gn == 1) & nueve).sum()} · 2.º {((J.dh != "N") & (J.gn == 2) & nueve).sum()}')
for et, m in (('2.º partido', (J.dh != 'N') & (J.gn == 2) & nueve), ('1.er partido', (J.dh != 'N') & (J.gn == 1) & nueve)):
    x = J[m]; print(f'   {et}: carreras − línea {(x.runs - x.linea).mean():+.2f} · más gana {100 * (x.runs > x.linea).sum() / (x.runs != x.linea).sum():.1f} %')
familia('MLB doble jornada → más', J, [('2.º partido (9 ent.)', ((J.dh != 'N') & (J.gn == 2) & nueve).values, 'p_mas'),
                                        ('2.º partido «S» (dos entradas, por aplazamiento)', ((J.dh == 'S') & (J.gn == 2) & nueve).values, 'p_mas'),
                                        ('1.er partido (9 ent.)', ((J.dh != 'N') & (J.gn == 1) & nueve).values, 'p_mas')])
familia('MLB doble jornada → menos', J, [('2.º partido (9 ent.)', ((J.dh != 'N') & (J.gn == 2) & nueve).values, 'p_menos'),
                                          ('2.º partido «S»', ((J.dh == 'S') & (J.gn == 2) & nueve).values, 'p_menos'),
                                          ('1.er partido (9 ent.)', ((J.dh != 'N') & (J.gn == 1) & nueve).values, 'p_menos'),
                                          ('7 entradas (2020-21), cualquiera', (J.sched_ent == 7).values, 'p_menos')])


# ---------------- B) parón largo NHL / NBA
def pago(q, g, e):
    q = np.where(np.isnan(q), -110., q); w = np.where(q < 0, 100. / -q, q / 100.); return np.where(e, 0., np.where(g, w, -1.))


for lg, D in (('nhl', S.limpiar_precios(S.sbr_nhl(HT))), ('nba', S.sbr_spread(HT, 'nba', ('1st', '2nd', '3rd', '4th')))):
    D = D.sort_values('fecha').reset_index(drop=True); ult = {}; dl, dv = [], []
    for r in D.itertuples():
        dl.append((r.fecha - ult[r.loc]).days if r.loc in ult else np.nan); dv.append((r.fecha - ult[r.vis]).days if r.vis in ult else np.nan)
        ult[r.loc] = ult[r.vis] = r.fecha
    D['dl'], D['dv'] = dl, dv
    D = D[D.to_c.notna() & (D.dl < 30) & (D.dv < 30)].copy(); tot = D.pl + D.pv
    qo = D.q_o.values.astype(float) if 'q_o' in D else np.full(len(D), np.nan); qu = D.q_u.values.astype(float) if 'q_u' in D else np.full(len(D), np.nan)
    D['p_mas'] = pago(qo, (tot > D.to_c).values, (tot == D.to_c).values); D['p_menos'] = pago(qu, (tot < D.to_c).values, (tot == D.to_c).values)
    mn = np.minimum(D.dl, D.dv)
    for u in (4, 5, 7):
        x = D[mn >= u]; print(f'{lg.upper()} los dos con ≥{u} días: n {len(x)} · total − línea {(x.pl + x.pv - x.to_c).mean():+.2f} · menos gana {100 * (x.pl + x.pv < x.to_c).sum() / (x.pl + x.pv != x.to_c).sum():.1f} %')
    familia(f'{lg.upper()} vuelta de parón (los dos equipos) → menos', D, [(f'≥{u} días', (mn >= u).values, 'p_menos') for u in (4, 5, 7)])
    familia(f'{lg.upper()} vuelta de parón (los dos equipos) → más', D, [(f'≥{u} días', (mn >= u).values, 'p_mas') for u in (4, 5, 7)])
print(f'\nRESUMEN: {FAM[0]} familias, {VAR[0]} variantes · pasan ENTRENO+ELEGIR {len(PASA)} (azar ~{FAM[0] * 0.16 * 0.16 * 1.5:.1f}) · '
      f'aprueban {len(APR)} (azar ~{FAM[0] * 0.16 * 0.16 * 1.5 * 0.05:.2f}): {APR or "ninguna"}')
