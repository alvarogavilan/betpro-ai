"""Últimas jornadas con NECESIDAD (lo contrario de «nada en juego», ya probado): los dos necesitan ganar, uno necesita
ganar y al otro le vale el empate, duelos directos por el descenso o por arriba.

Uso: python3 -I jornadas_finales.py <biblioteca_datos/futbol> <salida.txt>
Datos: football-data (biblioteca del repo), 19 divisiones con plazas conocidas (las del estudio futbol_estructural).
Tabla reconstruida solo con partidos ANTERIORES al día del partido (sin mirar el futuro). Los empates a puntos cuentan
en contra (no se sabe la diferencia de goles final): «necesita ganar» es prudente.
- necesita ganar (r = partidos que le quedan contando este): con empate hoy y ganando el resto no alcanza el objetivo
  ni en el mejor caso (rivales no suman), pero ganando sí puede.
- le vale el empate (solo r = 1): con empate lo asegura pase lo que pase, y perdiendo no lo tiene asegurado.
Precio: cierre Pinnacle → Bet365 (1X2 desde 2012-13; más/menos 2,5 y hándicap asiático desde 2019-20). Se muestra
también el ciego a cierre de Bet365.
"""
import os
import sys
from collections import defaultdict

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import comun  # noqa: E402

BIB, SAL = sys.argv[1], sys.argv[2]
OUT = open(SAL, 'w')


def P(*a):
    s = ' '.join(str(x) for x in a); print(s, flush=True); OUT.write(s + '\n')


M = pd.read_parquet(f'{BIB}/fd_europa_2005_2027.parquet')
M = M.rename(columns={'Div': 'div', 'Season': 'season', 'Date': 'date', 'HomeTeam': 'home', 'AwayTeam': 'away', 'FTHG': 'hg', 'FTAG': 'ag'})
M = M[M.hg.notna() & M.ag.notna() & M.home.notna()].copy()
M['date'] = pd.to_datetime(M['date']).dt.normalize()
M['hg'] = M.hg.astype(int); M['ag'] = M.ag.astype(int)
M = M.sort_values(['date', 'div', 'home']).reset_index(drop=True)


def col(c):
    return M[c].astype(float) if c in M.columns else pd.Series(np.nan, index=M.index)


def ok(o):
    return o.where((o > 1.01) & (o < 60))


def par(a_, b_, sufs):
    a = [ok(col(a_ + s)) for s in sufs]; b = [ok(col(b_ + s)) for s in sufs]
    ta = np.logical_and.reduce([x.notna() for x in a])
    return [x.where(ta, y) for x, y in zip(a, b)]


def win(o, cond):
    return np.where(np.isnan(o), np.nan, np.where(cond, o - 1, -1.0))


def ah(line, marg, o):
    line = np.asarray(line, float); marg = np.asarray(marg, float); o = np.asarray(o, float)

    def half(h):
        m = marg + h
        return np.where(m > 0, o - 1, np.where(m == 0, 0.0, -1.0))
    q = np.isclose((line * 4) % 2, 1)
    r = np.where(q, (half(line - 0.25) + half(line + 0.25)) / 2, half(line))
    return np.where(np.isnan(o) | np.isnan(line), np.nan, r)


res = np.sign(M.hg - M.ag).values; tot = (M.hg + M.ag).values; mg = (M.hg - M.ag).values
lc = col('AHCh').values
PAGOS = {}
for k, (h, d, a, o_, u_, ahh, aha) in {
        'c': tuple(par('PSC', 'B365C', ['H', 'D', 'A'])) + tuple(par('PC', 'B365C', ['>2.5', '<2.5'])) + tuple(par('PCAH', 'B365CAH', ['H', 'A'])),
        'b': tuple(ok(col(c)) for c in ('B365CH', 'B365CD', 'B365CA', 'B365C>2.5', 'B365C<2.5', 'B365CAHH', 'B365CAHA'))}.items():
    h, d, a, o_, u_, ahh, aha = [np.asarray(x, float) for x in (h, d, a, o_, u_, ahh, aha)]
    PAGOS[k] = {'H': win(h, res > 0), 'D': win(d, res == 0), 'A': win(a, res < 0), 'O': win(o_, tot > 2.5), 'U': win(u_, tot < 2.5),
                'AHH': ah(lc, mg, ahh), 'AHA': ah(-lc, -mg, aha)}
cH = np.asarray(par('PSC', 'B365C', ['H', 'D', 'A'])[0], float); cA = np.asarray(par('PSC', 'B365C', ['H', 'D', 'A'])[2], float)

U_ = {'E0': 7, 'E1': 6, 'E2': 6, 'E3': 7, 'EC': 7, 'SC1': 4, 'SC2': 4, 'SC3': 4, 'SP1': 7, 'SP2': 6, 'D1': 7, 'D2': 3,
      'I1': 7, 'I2': 8, 'F1': 5, 'F2': 5, 'N1': 8, 'P1': 5, 'T1': 4}
R_ = {'E0': 3, 'E1': 3, 'E2': 4, 'E3': 2, 'EC': 4, 'SC1': 1, 'SC2': 1, 'SC3': 1, 'SP1': 3, 'SP2': 4, 'D1': 3, 'D2': 3,
      'I1': 3, 'I2': 4, 'F1': 3, 'F2': 3, 'N1': 3, 'P1': 3, 'T1': 3}
AUTO = {'E1': 2, 'E2': 2, 'E3': 3, 'SP2': 2, 'D2': 2, 'I2': 2, 'F2': 2, 'EC': 1}  # ascenso directo
ultima = sorted(M.season.unique())[-1]
EST = {}  # (índice partido, 'h'/'a') → dict
for (dv, s), g in M[M['div'].isin(U_)].groupby(['div', 'season']):
    if s == ultima:
        continue
    eq = sorted(set(g.home) | set(g.away)); N = len(eq)
    total = pd.concat([g.home, g.away]).value_counts().to_dict()
    pts = dict.fromkeys(eq, 0); jug = dict.fromkeys(eq, 0)
    ks = sorted({1, U_[dv]} | ({AUTO[dv]} if dv in AUTO else set()))
    R = R_[dv]
    for d, gd in g.groupby('date'):
        rem = {t: total[t] - jug[t] for t in eq}
        mx = {t: pts[t] + 3 * rem[t] for t in eq}
        for idx, h, a in zip(gd.index, gd.home, gd.away):
            for lado, t in (('h', h), ('a', a)):
                p, r = pts[t], rem[t]
                if r > 5:
                    continue
                otros = [o for o in eq if o != t]
                po = np.array([pts[o] for o in otros]); mo = np.array([mx[o] for o in otros])
                fe = p + 1 + 3 * (r - 1); fw = p + 3 * r
                nec_arr = any(((po >= fe).sum() >= k) and ((po > fw).sum() < k) for k in ks)
                nec_abj = ((po < fe).sum() < R) and ((po < fw).sum() >= R)
                # lucha (como en futbol_estructural): alcanzable y no asegurado
                luch_arr = any(((po > fw).sum() < k) and ((mo >= p).sum() >= k) for k in ks)
                luch_abj = ((mo < p).sum() < R) and ((po < fw).sum() >= R)
                vale_e = False
                if r == 1:
                    vale_e = any(((mo >= p + 1).sum() < k) and ((mo >= p).sum() >= k) for k in ks) or \
                        (((mo < p + 1).sum() >= R) and ((mo < p).sum() < R))
                EST[(idx, lado)] = dict(r=r, nec=nec_arr or nec_abj, nec_arr=nec_arr, nec_abj=nec_abj,
                                        luch_arr=luch_arr, luch_abj=luch_abj, vale=vale_e and not (nec_arr or nec_abj))
        for h, a, x, y in zip(gd.home, gd.away, gd.hg, gd.ag):
            jug[h] += 1; jug[a] += 1
            pts[h] += 3 if x > y else (1 if x == y else 0); pts[a] += 3 if y > x else (1 if x == y else 0)

idx = sorted({i for i, _ in EST})
F = pd.DataFrame({'i': idx})
for lado in 'ha':
    for c in ('r', 'nec', 'nec_arr', 'nec_abj', 'luch_arr', 'luch_abj', 'vale'):
        F[f'{lado}_{c}'] = [EST.get((i, lado), {}).get(c, np.nan) for i in idx]
F = F.dropna(subset=['h_r', 'a_r'])
F['date'] = M.date.values[F.i]
F['r'] = F[['h_r', 'a_r']].min(axis=1)
for c in ('nec', 'nec_arr', 'nec_abj', 'luch_arr', 'luch_abj', 'vale'):
    F[f'h_{c}'] = F[f'h_{c}'].astype(bool); F[f'a_{c}'] = F[f'a_{c}'].astype(bool)
P(f'Partidos con ≤5 jornadas por jugar: {len(F)} · última jornada {int((F.r == 1).sum())}')
P(f"  ambos necesitan ganar (r≤3): {int(((F.r <= 3) & F.h_nec & F.a_nec).sum())} · r=1: {int(((F.r == 1) & F.h_nec & F.a_nec).sum())}")
P(f"  uno necesita ganar y al otro le vale el empate (r=1): {int(((F.r == 1) & ((F.h_nec & F.a_vale) | (F.a_nec & F.h_vale))).sum())}")


def pagos_partido(sel, b):
    i = F.i.values[sel]
    return F.date.values[sel], PAGOS['c'][b][i], PAGOS['b'][b][i]


def var_partido(fam, nom, sel, bets=('O', 'U', 'D', 'H', 'A', 'AHH', 'AHA')):
    sel = np.asarray(sel, bool)
    nb = {'O': 'más 2,5', 'U': 'menos 2,5', 'D': 'empate', 'H': 'local 1X2', 'A': 'visitante 1X2', 'AHH': 'local AH', 'AHA': 'visitante AH'}
    for b in bets:
        f, x, xb = pagos_partido(sel, b)
        comun.evalua(fam, f'{nom} → {nb[b]}', f, x, xb)


def var_foco(fam, nom, sel_h, sel_a, bets=('fav1x2', 'favAH', 'con1x2', 'conAH', 'D', 'O', 'U')):
    """Foco = equipo que cumple la condición (si cumplen los dos, el partido no cuenta). Apuesta a favor/en contra."""
    sh = np.asarray(sel_h, bool) & ~np.asarray(sel_a, bool); sa = np.asarray(sel_a, bool) & ~np.asarray(sel_h, bool)
    i_h, i_a = F.i.values[sh], F.i.values[sa]
    fechas = np.concatenate([F.date.values[sh], F.date.values[sa]])
    mapa = {'fav1x2': ('H', 'A'), 'favAH': ('AHH', 'AHA'), 'con1x2': ('A', 'H'), 'conAH': ('AHA', 'AHH'), 'D': ('D', 'D'),
            'O': ('O', 'O'), 'U': ('U', 'U')}
    nb = {'fav1x2': 'a favor 1X2', 'favAH': 'a favor AH', 'con1x2': 'en contra 1X2', 'conAH': 'en contra AH', 'D': 'empate',
          'O': 'más 2,5', 'U': 'menos 2,5'}
    for b in bets:
        bh, ba = mapa[b]
        x = np.concatenate([PAGOS['c'][bh][i_h], PAGOS['c'][ba][i_a]]); xb = np.concatenate([PAGOS['b'][bh][i_h], PAGOS['b'][ba][i_a]])
        comun.evalua(fam, f'{nom} → {nb[b]}', fechas, x, xb)


r = F.r.values
H, A = F, F
f = 'J1 Los dos necesitan ganar'
var_partido(f, 'ambos necesitan ganar, quedan ≤3', (r <= 3) & F.h_nec & F.a_nec)
var_partido(f, 'ambos necesitan ganar, quedan ≤2', (r <= 2) & F.h_nec & F.a_nec)
var_partido(f, 'ambos necesitan ganar, última jornada', (r == 1) & F.h_nec & F.a_nec, bets=('O', 'U', 'D'))
f = 'J2 Uno necesita ganar, al otro le vale el empate (última jornada)'
var_foco(f, 'necesita ganar vs rival al que le vale el empate', (r == 1) & F.h_nec & F.a_vale, (r == 1) & F.a_nec & F.h_vale)
f = 'J3 Necesita ganar (rival con cualquier situación)'
var_foco(f, 'necesita ganar, quedan ≤3 (rival no)', (r <= 3) & F.h_nec, (r <= 3) & F.a_nec)
oddf_h = cH[F.i.values]; oddf_a = cA[F.i.values]
var_foco(f, 'necesita ganar y es no favorito (cuota ≥3), quedan ≤3', (r <= 3) & F.h_nec & (oddf_h >= 3), (r <= 3) & F.a_nec & (oddf_a >= 3),
         bets=('fav1x2', 'favAH', 'O'))
var_foco(f, 'necesita ganar y es favorito (cuota <2), quedan ≤3', (r <= 3) & F.h_nec & (oddf_h < 2), (r <= 3) & F.a_nec & (oddf_a < 2),
         bets=('fav1x2', 'favAH', 'con1x2', 'D'))
f = 'J4 Duelo directo'
var_partido(f, 'ambos luchan por no bajar, quedan ≤5', (r <= 5) & F.h_luch_abj & F.a_luch_abj, bets=('O', 'U', 'D', 'H', 'AHH', 'AHA'))
var_partido(f, 'ambos luchan por no bajar, quedan ≤2', (r <= 2) & F.h_luch_abj & F.a_luch_abj, bets=('O', 'U', 'D'))
var_partido(f, 'ambos luchan arriba, quedan ≤5', (r <= 5) & F.h_luch_arr & F.a_luch_arr, bets=('O', 'U', 'D', 'H', 'AHH', 'AHA'))
var_partido(f, 'ambos luchan arriba, quedan ≤2', (r <= 2) & F.h_luch_arr & F.a_luch_arr, bets=('O', 'U', 'D'))
N, E, A_ = comun.informe(P, 'Últimas jornadas con necesidad')

# ── Añadido DESPUÉS de ver la tabla (no cuenta como aprobado: se contrasta en una muestra independiente) ──
# En J3 el empate pierde en los tres tramos (−14 %, −22 %, −23 %): cuando un equipo necesita ganar hay menos empates
# de lo que dice el precio. La apuesta ejecutable es «no empate» = doble oportunidad 12, sintetizada repartiendo la
# apuesta entre local y visitante (dutching) a las cuotas de cierre. Contraste independiente: temporadas 2005-06 a
# 2011-12 (no usadas arriba: sin cierre de Pinnacle) con las cuotas Bet365 previas (las únicas de entonces).
def dutch(oh, oa, r_):
    c = 1 / oh + 1 / oa
    return np.where(np.isnan(oh) | np.isnan(oa), np.nan, np.where(r_ != 0, 1 / c - 1, -1.0))


cHc, _, cAc = [np.asarray(x, float) for x in par('PSC', 'B365C', ['H', 'D', 'A'])]
b0H, b0A = np.asarray(ok(col('B365H')), float), np.asarray(ok(col('B365A')), float)
P('\n=== Pista posterior: «necesita ganar» → NO empate (doble oportunidad 12 por dutching) ===')
for nom, sel in (('necesita ganar uno (el otro no), quedan ≤3', (r <= 3) & (F.h_nec ^ F.a_nec)),
                 ('necesita ganar alguno, quedan ≤3', (r <= 3) & (F.h_nec | F.a_nec)),
                 ('necesita ganar uno, quedan ≤2', (r <= 2) & (F.h_nec ^ F.a_nec)),
                 ('necesita ganar y es favorito (cuota <2), quedan ≤3', (r <= 3) & ((F.h_nec & (oddf_h < 2)) | (F.a_nec & (oddf_a < 2))))):
    sel = np.asarray(sel, bool); i = F.i.values[sel]; fe = F.date.values[sel]
    x = dutch(cHc[i], cAc[i], res[i])
    rr = comun.evalua('J5 (posterior) no empate', nom + ' → 12 dutching cierre', fe, x)
    viejo = fe < np.datetime64('2012-07-01')
    xv = dutch(b0H[i][viejo], b0A[i][viejo], res[i][viejo])
    P(f'  {nom}: 2012-26 cierre {comun.fmt(rr["todo"]) if rr else "—"} · ciego {comun.fmt(rr["ci"]) if rr else "—"} || '
      f'2005-12 independiente (Bet365 previa) {comun.fmt(comun.st(xv))}')
    ne = np.isnan(xv); emp = (res[i][viejo] == 0)[~ne]
    pimp = ((1 / b0H[i][viejo]) + (1 / b0A[i][viejo]))[~ne]
    P(f'      empates reales 2005-12 {emp.mean():.3f} (n {len(emp)})')
