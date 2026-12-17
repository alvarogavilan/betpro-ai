"""Césped artificial en fútbol: efecto físico y prueba de mercado (ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 %).
Uso: python3 -I analisis.py <dir football-data con main/ y new/>   (salida por pantalla → salida.txt)
Superficie por equipo y temporada: estadios.py (fuentes Wikipedia documentadas allí).
Precio principal: Pinnacle (cierre si existe; si no, previo); sin Pinnacle, Bet365. Se informa también solo-Bet365."""
import sys, os
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import datos
from estadios import superficie, dimensiones

FD = sys.argv[1]
F = datos.cargar(FD)
F['art_l'] = [superficie(p, t, y, l) for p, t, y, l in zip(F.pais, F.home, F.temp, F.liga)]
F['art_v'] = [superficie(p, t, y, l) for p, t, y, l in zip(F.pais, F.away, F.temp, F.liga)]
F = F[F.art_l.notna() & F.art_v.notna()].copy()   # solo partidos con la superficie de ambos conocida
F['art_l'] = F.art_l.astype(int); F['art_v'] = F.art_v.astype(int)
# primera temporada tras un cambio de superficie del local (experimento natural)
prev = {(p, t, y, l): superficie(p, t, y - 1, l) for p, t, y, l in set(zip(F.pais, F.home, F.temp, F.liga))}
F['cambio_l'] = [(np.nan if prev[(p, t, y, l)] is None else int(a) - int(prev[(p, t, y, l)])) for p, t, y, l, a in zip(F.pais, F.home, F.temp, F.liga, F.art_l)]
F['grupo'] = np.select([F.liga.str.startswith('SC'), F.liga.isin(['EC', 'E3', 'E2']), F.liga.isin(['F1', 'F2'])], ['SCO', 'ENG', 'FRA'], F.liga)
dims = [dimensiones(p, t, y) for p, t, y in zip(F.pais, F.home, F.temp)]
F['area'] = [d[0] * d[1] if d else np.nan for d in dims]
# mes dentro de la temporada (para «primeros partidos en artificial» y el invierno)
F['mes'] = F.fecha.dt.month

# precios
RP = datos.retornos(F, 'p'); RB = datos.retornos(F, 'b')
R = {k: np.where(np.isfinite(RP[k]), RP[k], RB[k]) for k in RP}
MERC = ['1x2_H', '1x2_D', '1x2_A', 'ah_L', 'ah_V', 'mas25', 'menos25']
# cortes comunes por tipo de mercado (fechas con precio)
CORTES = {}
for k in MERC:
    f = np.sort(F.fecha.values[np.isfinite(R[k])])
    CORTES[k] = (f[len(f) // 2], f[3 * len(f) // 4])


def res(r):
    r = r[np.isfinite(r)]
    n = len(r)
    if n < 2: return n, np.nan, np.nan
    sd = r.std(ddof=1)
    return n, r.mean(), r.mean() / (sd / np.sqrt(n)) if sd > 0 else np.nan


def evaluar(m, k):
    r = R[k][m]; f = F.fecha.values[m]; c1, c2 = CORTES[k]
    out = [res(r[f < c1]), res(r[(f >= c1) & (f < c2)]), res(r[f >= c2])]
    (n1, r1, z1), (n2, r2, z2), (n3, r3, z3) = out
    pasa = bool(n1 >= 30 and n2 >= 20 and z1 > 1 and z2 > 1)
    aprueba = bool(pasa and n3 >= 80 and r3 > 0 and z3 > 1.65)
    rb = RB[k][m]; fb = f
    nb, rbc, zb = res(rb[fb >= c2])
    return dict(n_e=n1, roi_e=r1, z_e=z1, n_l=n2, roi_l=r2, z_l=z2, n_c=n3, roi_c=r3, z_c=z3, pasa=pasa, aprueba=aprueba,
                b365_n_c=nb, b365_roi_c=rbc, b365_z_c=zb)


# ---------------------------------------------------------------- 1) efecto físico (sin apostar)
print('partidos con superficie conocida de ambos:', len(F), '· por grupo:', F.groupby('grupo').size().to_dict())
print('partidos con local en artificial:', int(F.art_l.sum()), '· por grupo:', F[F.art_l == 1].groupby('grupo').size().to_dict())
print('cortes 1X2:', str(CORTES['1x2_H'][0])[:10], str(CORTES['1x2_H'][1])[:10], '· cortes AH/OU:', str(CORTES['ah_L'][0])[:10], str(CORTES['ah_L'][1])[:10])


def efecto(m, nombre):
    d = F[m]
    hw = (d.dg > 0) - d.qH; ov = (d.goles > 2.5) - d.qO
    a = hw.dropna(); b = ov.dropna()
    za = a.mean() / (a.std() / np.sqrt(len(a))) if len(a) > 2 else np.nan
    zb = b.mean() / (b.std() / np.sqrt(len(b))) if len(b) > 2 else np.nan
    print(f'  {nombre:<55} n {len(d):>6} · local gana {(d.dg > 0).mean():.3f} vs mercado {d.qH.mean():.3f} (Δ {a.mean():+.3f}, z {za:+.1f})'
          f' · más 2,5 {(d.goles > 2.5).mean():.3f} vs {d.qO.mean():.3f} (Δ {b.mean():+.3f}, z {zb:+.1f}, n {len(b)}) · goles {d.goles.mean():.2f}')


print('\n1) EFECTO FÍSICO frente al precio justo (Pinnacle sin margen; si falta, media/Bet365)')
for g in ['todos'] + sorted(F.grupo.unique()):
    mg = (F.grupo == g) if g != 'todos' else np.ones(len(F), bool)
    if (F.art_l[mg] == 1).sum() < 50 and (F.art_v[mg] == 1).sum() < 50: continue
    print(f' [{g}]')
    efecto(mg & (F.art_l == 1) & (F.art_v == 0), 'local artificial · visitante natural (AN)')
    efecto(mg & (F.art_l == 1) & (F.art_v == 1), 'local artificial · visitante artificial (AA)')
    efecto(mg & (F.art_l == 0) & (F.art_v == 1), 'local natural · visitante artificial (NA)')
    efecto(mg & (F.art_l == 0) & (F.art_v == 0), 'local natural · visitante natural (NN)')
print(' cambios de superficie del local (primera temporada tras el cambio):')
efecto((F.cambio_l == 1).values, 'pasa a ARTIFICIAL (1.ª temporada)')
efecto((F.cambio_l == -1).values, 'pasa a NATURAL (1.ª temporada)')
efecto(((F.cambio_l == 1) & (F.mes.isin([1, 2, 3, 4, 5, 7, 8, 9]))).values, 'pasa a ARTIFICIAL, primeros meses')
if F.area.notna().any():
    print(' dimensiones (área del campo):')
    q = F.area.dropna().quantile([0.2, 0.8]).values
    efecto((F.area <= q[0]).values, f'campo pequeño (≤{q[0]:.0f} m²)')
    efecto((F.area >= q[1]).values, f'campo grande (≥{q[1]:.0f} m²)')

# ---------------------------------------------------------------- 2) prueba de mercado
SUB = {}
for g in ['todos'] + sorted(F.grupo.unique()):
    mg = (F.grupo == g).values if g != 'todos' else np.ones(len(F), bool)
    an = mg & (F.art_l == 1).values & (F.art_v == 0).values
    na = mg & (F.art_l == 0).values & (F.art_v == 1).values
    al = mg & (F.art_l == 1).values
    if an.sum() >= 150: SUB[('a_visitante_natural_en_artificial', g)] = an
    if na.sum() >= 150: SUB[('a_visitante_artificial_en_natural', g)] = na
    if al.sum() >= 150 and al.sum() != an.sum(): SUB[('b_local_artificial', g)] = al
# variantes de tiempo para AN (todas las ligas): invierno (nov-mar) y primeros meses de temporada
an_all = (F.art_l == 1).values & (F.art_v == 0).values
SUB[('a_AN_invierno_nov_mar', 'todos')] = an_all & F.mes.isin([11, 12, 1, 2, 3]).values
SUB[('a_AN_ligas_poco_artificial', 'SCO+N1+ENG+USA+SWZ+RUS+DNK+FRA')] = an_all & F.grupo.isin(['SCO', 'N1', 'ENG', 'USA', 'SWZ', 'RUS', 'DNK', 'FRA']).values
SUB[('d_cambio_a_artificial_1a_temporada', 'todos')] = (F.cambio_l == 1).values
SUB[('d_cambio_a_natural_1a_temporada', 'todos')] = (F.cambio_l == -1).values
if F.area.notna().sum() > 1000:
    q = F.area.dropna().quantile([0.2, 0.8]).values
    SUB[('c_campo_pequeno', 'todos')] = (F.area <= q[0]).values
    SUB[('c_campo_grande', 'todos')] = (F.area >= q[1]).values

filas = []
for (fam, g), m in SUB.items():
    for k in MERC:
        if np.isfinite(R[k][m]).sum() < 100: continue
        e = evaluar(m, k); e.update(familia=fam, grupo=g, mercado=k, n=int(np.isfinite(R[k][m]).sum()), roi=np.nanmean(R[k][m]))
        filas.append(e)
D = pd.DataFrame(filas)
nv = len(D); ev = D[D.n_e >= 30]
print(f'\n2) MERCADO: {D.familia.nunique()} familias, {nv} variantes ({len(ev)} con n entreno ≥30)')
print(f'   pasan ENTRENO+ELEGIR (z>1 y z>1): {int(D.pasa.sum())} (azar ≈ {len(ev) * 0.16 * 0.16:.1f}) · '
      f'aprueban CIEGO (ROI>0, z>1,65, n≥80): {int(D.aprueba.sum())} (azar ≈ {len(ev) * 0.16 * 0.16 * 0.05:.2f}) · '
      f'sospechosas (ROI ciego >30 %): {int((D.aprueba & (D.roi_c > 0.30)).sum())}')
cols = ['familia', 'grupo', 'mercado', 'n', 'roi', 'n_e', 'roi_e', 'z_e', 'n_l', 'roi_l', 'z_l', 'n_c', 'roi_c', 'z_c', 'b365_n_c', 'b365_roi_c', 'aprueba']
with pd.option_context('display.width', 260, 'display.max_columns', 30, 'display.max_rows', 500, 'display.float_format', '{:.3f}'.format):
    print('-- las que pasan ENTRENO+ELEGIR:')
    print(D[D.pasa][cols].to_string(index=False) if D.pasa.any() else '(ninguna)')
    print('-- mejores 12 por z a ciegas (n_c ≥ 80, solo informativo, sin pasar fases):')
    print(D[D.n_c >= 80].sort_values('z_c', ascending=False).head(12)[cols].to_string(index=False))
    print('-- todas las variantes:')
    print(D[cols].to_string(index=False))
D.to_csv(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'variantes.csv'), index=False)

# ---------------------------------------------------------------- 3) ¿el efecto se ha ido al precio? Δ (gana local − prob. justa) por fase
print('\n3) EFECTO «visitante de natural en artificial» POR FASE (Δ victoria local frente a la prob. justa sin margen)')
c1, c2 = CORTES['1x2_H']
for g in ['todos', 'SCO', 'USA', 'NOR', 'SWE', 'N1', 'SWZ']:
    mg = (F.grupo == g) if g != 'todos' else pd.Series(True, index=F.index)
    for nom, m in (('AN', (F.art_l == 1) & (F.art_v == 0)), ('NA', (F.art_l == 0) & (F.art_v == 1))):
        txt = []
        for fase, mf in (('ENTRENO', F.fecha < c1), ('ELEGIR', (F.fecha >= c1) & (F.fecha < c2)), ('CIEGO', F.fecha >= c2)):
            d = F[mg & m & mf]; x = ((d.dg > 0) - d.qH).dropna()
            z = x.mean() / (x.std() / np.sqrt(len(x))) if len(x) > 2 else np.nan
            txt.append(f'{fase} n {len(x):>5} Δ {x.mean():+.3f} (z {z:+.1f})')
        print(f'  {g:<5} {nom}: ' + ' · '.join(txt))
