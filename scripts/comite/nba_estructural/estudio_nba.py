"""Comité NBA estructural «tipo viento NFL»: trío arbitral, altitud, descanso desigual, 3 en 4 / 4 en 6 / 5 en 7,
final de gira larga, tras prórroga, back-to-back con viaje, husos horarios / hora del cuerpo y totales extremos.
Apuestas a −110 (o a la cuota real de la casa de ESPN cuando la hay) al cierre; los factores de calendario (conocidos
con días de antelación) también a la línea de apertura. Árbitros: solo al cierre (las designaciones salen el mismo día).
Uso: python3 -I estudio_nba.py <base_nba.parquet>"""
import os, sys
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motor import Comite, res_total, res_hand, etapas, zr
from arbitros import tendencias, percentil_previo

D = pd.read_parquet(sys.argv[1]).sort_values(['fecha', 't']).reset_index(drop=True)
D['pts'] = D.ph + D.pa; D['mar'] = D.ph - D.pa
ok = D.to_c.notna().values
et, c1, c2 = etapas(D.fecha.values, ok)
EX = (D.fecha >= '2025-08-01').values
print(f'NBA: {len(D)} partidos ESPN, {ok.sum()} con cierre · ENTRENO < {str(c1)[:10]} ≤ ELEGIR < {str(c2)[:10]} ≤ CIEGO '
      f'(2025-27 dentro del ciego: {(ok & EX).sum()})')
print('Fuente de cuotas por etapa:', pd.crosstab(et[ok], D.fuente[ok]).to_dict())
oc, uc = res_total(D.pts.values, D.to_c.values, D.q_o.values, D.q_u.values)
oo, uo = res_total(D.pts.values, D.to_o.values)
hc, vc = res_hand(D.mar.values, D.sp_c.values)
ho, vo = res_hand(D.mar.values, D.sp_o.values)
print(f'Control: más al cierre {np.mean(oc[~np.isnan(oc)] > 0) * 100:.1f}% · local cubre {np.mean(hc[~np.isnan(hc)] > 0) * 100:.1f}% · '
      f'corr(total, puntos) {np.corrcoef(D.to_c[ok], D.pts[ok])[0, 1]:.2f}')

# ------------------------------------------------------------------ árbitros
def media_previa(col):
    """media de la liga en la temporada con partidos de días anteriores (sin el propio día)."""
    g = D.groupby(['temp', 'fecha'])[col].agg(['sum', 'count']).groupby(level=0).cumsum()
    g = g.groupby(level=0).shift(1)
    m = (g['sum'] / g['count']).rename(col + '_lg')
    return D.join(m, on=['temp', 'fecha'])[col + '_lg']
D.loc[D.fta <= 0, 'fta'] = np.nan; D.loc[D.fouls <= 0, 'fouls'] = np.nan
D['r_tot'] = D.pts - D.to_c
D['r_fta'] = D.fta - media_previa('fta')
D['r_fou'] = D.fouls - media_previa('fouls')
D['r_h'] = D.mar + D.sp_c
D['r_mov'] = D.to_c - D.to_o
T = tendencias(D, ['r_tot', 'r_fta', 'r_fou', 'r_h'])
D = pd.concat([D, T], axis=1)
nref = D.ofic_s.fillna('').str.split('|').apply(len)
print(f'Partidos con trío arbitral: {(nref >= 3).mean() * 100:.1f}% · árbitros distintos: {D.ofic_s.fillna("").str.split("|").explode().nunique()}')


def tabla_quintiles(nombre, pc):
    """puntos − cierre y % de «más» por quintil del percentil del trío (todas las etapas juntas y solo el ciego)."""
    print(f'\n{nombre}: quintil del trío → puntos − cierre (media) · % más (sin empates) · n   [todo | ciego]')
    for qi in range(5):
        lo, hi = qi / 5, (qi + 1) / 5
        cel = []
        for mk in (np.ones(len(D), bool), et == 2):
            mm = mk & ~np.isnan(pc) & (pc >= lo) & (pc < hi) & D.r_tot.notna().values
            r = D.r_tot.values[mm]; w = (r[r != 0] > 0).mean() * 100 if (r != 0).sum() else np.nan
            cel.append(f'{r.mean():+5.2f} pts · {w:4.1f}% · n{mm.sum():5d}')
        print(f'   Q{qi + 1}: ' + ' | '.join(cel))
C = Comite('NBA')
# percentil de la tendencia del trío entre los 2.000 partidos anteriores (escala estable en el tiempo)
PC = {c: percentil_previo(D[c].where(D.r_tot_nmin >= 15).values, D.fecha.values) for c in T.columns if not c.endswith('nmin')}
tabla_quintiles('Trío por tiros libres (carrera)', PC['r_fta_car']); tabla_quintiles('Trío por puntos − cierre (carrera)', PC['r_tot_car'])
print('\nDiagnóstico árbitros (correlaciones por etapa: tendencia del trío vs lo que pasa en el partido; nmin ≥ 15):')
exp = (D.r_tot_nmin >= 15).values
for s in ('car', 'rec'):
    for m, y, nom in (('r_tot', 'r_tot', 'puntos − cierre'), ('r_fta', 'r_fta', 'TL − media'), ('r_fta', 'r_tot', 'puntos − cierre'),
                      ('r_fou', 'r_fou', 'faltas − media'), ('r_tot', 'r_mov', 'cierre − apertura'), ('r_fta', 'r_mov', 'cierre − apertura'),
                      ('r_h', 'r_h', 'ATS local')):
        cs = []
        for e in (0, 1, 2):
            mm = exp & (et == e) & D[f'{m}_{s}'].notna().values & D[y].notna().values
            cs.append(f'{np.corrcoef(D[f"{m}_{s}"][mm], D[y][mm])[0, 1]:+.3f} (n{mm.sum()})' if mm.sum() > 100 else '   —   ')
        print(f'   {m}_{s:3s} → {nom:18s}: ' + ' | '.join(cs))

for s, sn in (('car', 'carrera'), ('rec', 'reciente')):
    for m, mn in (('r_tot', 'puntos−cierre'), ('r_fta', 'tiros libres'), ('r_fou', 'faltas')):
        sc = PC[f'{m}_{s}']; base = exp & ~np.isnan(sc)
        for q in (0.10, 0.20, 0.33):
            hi, lo = 1 - q, q
            C.var(f'A1 Trío arbitral → total ({mn}, {sn})', f'top {int(q * 100)}% → más', oc, base & (sc >= hi), et, EX)
            C.var(f'A1 Trío arbitral → total ({mn}, {sn})', f'bottom {int(q * 100)}% → menos', uc, base & (sc <= lo), et, EX)
            # aproximación a la línea disponible al publicarse el trío (9:00 ET): la de apertura (optimista)
            C.var(f'A3 Trío arbitral → total a la APERTURA ({mn}, {sn})', f'top {int(q * 100)}% → más', oo, base & (sc >= 1 - q), et, EX)
            C.var(f'A3 Trío arbitral → total a la APERTURA ({mn}, {sn})', f'bottom {int(q * 100)}% → menos', uo, base & (sc <= q), et, EX)
    sc = PC[f'r_h_{s}']; base = exp & ~np.isnan(sc)
    for q in (0.10, 0.20):
        hi, lo = 1 - q, q
        C.var(f'A2 Trío arbitral → hándicap (sesgo local, {sn})', f'top {int(q * 100)}% → local', hc, base & (sc >= hi), et, EX)
        C.var(f'A2 Trío arbitral → hándicap (sesgo local, {sn})', f'bottom {int(q * 100)}% → visitante', vc, base & (sc <= lo), et, EX)

# ------------------------------------------------------------------ calendario / físico
nn = ~D.neutral.values
def g(c): return D[c].values.astype(float)
hd, ad = g('h_descanso'), g('a_descanso')

def lados(fam, nom, cond_tired_home, cond_tired_away, apertura=True):
    """apuesta contra el equipo «cansado» (hándicap): si el cansado es el local → visitante; y viceversa."""
    for lin, (L_, V_) in (('cierre', (hc, vc)),) + ((('apertura', (ho, vo)),) if apertura else ()):
        y = np.where(cond_tired_away, L_, np.where(cond_tired_home, V_, np.nan))
        C.var(fam, f'{nom} · contra el cansado · {lin}', y, cond_tired_home | cond_tired_away, et, EX)

def totales(fam, nom, cond):
    for lin, (O_, U_) in (('cierre', (oc, uc)), ('apertura', (oo, uo))):
        C.var(fam, f'{nom} → más · {lin}', O_, cond, et, EX)
        C.var(fam, f'{nom} → menos · {lin}', U_, cond, et, EX)

# 1. altitud
alt = (g('h_alt') >= 1200) & nn
F = 'F1 Altitud (Denver/Utah)'
lados(F, 'visitante en altitud', np.zeros(len(D), bool), alt)
lados(F, 'visitante en altitud y jugó ayer', np.zeros(len(D), bool), alt & (ad == 0))
lados(F, 'visitante en altitud, 2.º partido seguido en altitud', np.zeros(len(D), bool), alt & D.a_alt_prev_seguida.values.astype(bool))
lados(F, 'visitante en altitud, llega desde ≤500 m y jugó ayer', np.zeros(len(D), bool), alt & (ad == 0) & (g('a_palt') <= 500))
totales(F, 'visitante en altitud y jugó ayer', alt & (ad == 0))
totales(F, 'visitante 2.º seguido en altitud', alt & D.a_alt_prev_seguida.values.astype(bool))
# 2. descanso desigual
F = 'F2 Descanso desigual'
lados(F, 'jugó ayer vs rival con ≥1 día', (hd == 0) & (ad >= 1) & nn, (ad == 0) & (hd >= 1) & nn)
lados(F, 'jugó ayer vs rival con ≥2 días', (hd == 0) & (ad >= 2) & nn, (ad == 0) & (hd >= 2) & nn)
lados(F, 'diferencia de descanso ≥2 días (rival ≤1)', (ad - hd >= 2) & (hd <= 1) & nn, (hd - ad >= 2) & (ad <= 1) & nn)
totales(F, 'ambos jugaron ayer', (hd == 0) & (ad == 0))
totales(F, 'ambos con ≥2 días de descanso', (hd >= 2) & (ad >= 2))
# 3. densidad: 3 en 4, 4 en 6, 5 en 7
F = 'F3 Densidad de calendario'
for c, k, nom in (('en4', 3, '3 en 4 noches'), ('en6', 4, '4 en 6 noches'), ('en7', 5, '5 en 7 noches')):
    th, ta = g('h_' + c) >= k, g('a_' + c) >= k
    lados(F, f'{nom} vs rival que no', th & ~ta, ta & ~th)
    totales(F, f'alguno en {nom}', th | ta)
# 4. gira larga
F = 'F4 Gira larga'
for k in (4, 5, 6):
    lados(F, f'visitante en su partido ≥{k} de gira', np.zeros(len(D), bool), (g('a_gira') >= k) & nn)
for k in (4, 5):
    lados(F, f'local vuelve de gira de ≥{k} (1.º en casa)', (g('h_vuelve_de') >= k) & nn, np.zeros(len(D), bool))
totales(F, 'visitante ≥5 de gira', (g('a_gira') >= 5) & nn)
# 5. tras prórroga
F = 'F5 Tras prórroga'
pot_h, pot_a = D.h_prev_ot.fillna(False).values.astype(bool), D.a_prev_ot.fillna(False).values.astype(bool)
lados(F, 'prórroga ayer (back-to-back)', pot_h & (hd == 0) & ~(pot_a & (ad == 0)), pot_a & (ad == 0) & ~(pot_h & (hd == 0)))
lados(F, 'prórroga en el partido anterior', pot_h & ~pot_a, pot_a & ~pot_h)
totales(F, 'alguno con prórroga ayer', (pot_h & (hd == 0)) | (pot_a & (ad == 0)))
# 6. back-to-back con viaje
F = 'F6 Back-to-back con viaje'
km_h, km_a, dz_h, dz_a = g('h_km'), g('a_km'), g('h_dtz'), g('a_dtz')
for k in (1000, 1500, 2500):
    lados(F, f'jugó ayer y viajó ≥{k} km (rival no jugó ayer)', (hd == 0) & (km_h >= k) & (ad >= 1) & nn, (ad == 0) & (km_a >= k) & (hd >= 1) & nn)
lados(F, 'jugó ayer y cruzó ≥2 husos (rival no)', (hd == 0) & (np.abs(dz_h) >= 2) & (ad >= 1) & nn, (ad == 0) & (np.abs(dz_a) >= 2) & (hd >= 1) & nn)
lados(F, 'jugó ayer y viajó al este ≥2 husos (rival no)', (hd == 0) & (dz_h >= 2) & (ad >= 1) & nn, (ad == 0) & (dz_a >= 2) & (hd >= 1) & nn)
totales(F, 'visitante jugó ayer y viajó ≥1500 km', (ad == 0) & (km_a >= 1500))
# 7. husos / hora del cuerpo
F = 'F7 Husos y hora del cuerpo'
hb_a = g('a_h_cuerpo'); tzc_a, tz = g('a_tzcasa'), g('a_tz')
lados(F, 'visitante del Pacífico en el Este, partido ≤ 13 h de su reloj', np.zeros(len(D), bool), (tzc_a <= -7) & (tz - tzc_a >= 2) & (hb_a <= 13) & nn)
lados(F, 'visitante del Este en el Oeste, partido ≥ 22 h de su reloj', np.zeros(len(D), bool), (tzc_a >= -5) & (tzc_a - tz >= 2) & (hb_a >= 22) & nn)
lados(F, 'visitante cruza ≥3 husos desde su último partido', np.zeros(len(D), bool), (np.abs(dz_a) >= 3) & nn)
lados(F, 'visitante del Oeste, 1.ª visita al Este (cruza ≥2 husos al este)', np.zeros(len(D), bool), (tzc_a <= -7) & (dz_a >= 2) & nn)
totales(F, 'partido de mediodía (≤ 15 h local)', g('h_h_local') <= 15)
# 8. totales extremos (ritmo) respecto a la media de la liga de los 30 días previos
F = 'F8 Totales extremos (ritmo)'
dm = D[ok].groupby('fecha').to_c.agg(['sum', 'count'])
roll = dm.rolling('30D').sum().shift(1); lg = (roll['sum'] / roll['count']).rename('lg30')
D = D.join(lg, on='fecha'); dif = (D.to_c - D.lg30).values; b = ok & ~np.isnan(dif)
for q in (0.05, 0.10):
    hi = np.nanquantile(dif[b & (et == 0)], 1 - q); lo = np.nanquantile(dif[b & (et == 0)], q)
    C.var(F, f'total ≥ media +{hi:.1f} (top {int(q * 100)}%) → menos', uc, b & (dif >= hi), et, EX)
    C.var(F, f'total ≤ media {lo:.1f} (bottom {int(q * 100)}%) → más', oc, b & (dif <= lo), et, EX)
# 9. combinación árbitros × calendario (los dos mecanismos de «más/menos» más citados)
F = 'F9 Árbitros × calendario'
sc = PC['r_fta_car']; bb = exp & ~np.isnan(sc)
hi, lo = 0.67, 0.33
C.var(F, 'trío de muchos TL y ambos con ≥1 día → más', oc, bb & (sc >= hi) & (hd >= 1) & (ad >= 1), et, EX)
C.var(F, 'trío de pocos TL y alguno jugó ayer → menos', uc, bb & (sc <= lo) & ((hd == 0) | (ad == 0)), et, EX)

RES = C.resumen()
D.to_parquet(os.path.join(os.path.dirname(sys.argv[1]), 'nba_con_arbitros.parquet'))
