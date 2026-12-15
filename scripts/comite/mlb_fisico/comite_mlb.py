"""¿Hay un «viento NFL» en la MLB? Efecto físico frente a la media y frente a la línea de cierre, y comité ENTRENO/ELEGIR/CIEGO
con cuotas reales de más/menos (SBRO 2010-2021 y ESPN 2022-2026) + contraste con Kalshi 2025-26 (ask real).
Uso: python3 -I comite_mlb.py <dir_datos> <dir_sbr_xlsx> [features_mlb.parquet] > salida_comite.txt"""
import sys, os, json, gzip, math
import numpy as np, pandas as pd
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI); sys.path.insert(0, os.path.join(AQUI, '..', 'fisico_otros'))
from base_mlb import construir, unir_lineas, contexto, orientacion
from metodo import cortes, evaluar, informe, resumen

D, SB = sys.argv[1], sys.argv[2]
PQ = sys.argv[3] if len(sys.argv) > 3 else None
pd.set_option('display.width', 250); pd.set_option('display.max_columns', 40); pd.set_option('display.max_rows', 300)
J, B, E = construir(D, SB)
J = unir_lineas(J, SB, D, PQ)
J = contexto(J, B)
J['año'] = J.t.dt.year
print('partidos terminados', len(J), '· con línea', int(J.linea.notna().sum()), J.groupby('fuente').size().to_dict())
print('cruce SBRO con marcador distinto (descartados):', int(J.sbr_descuadre.sum()))
print('línea por temporada:'); print(J.groupby('año').agg(n=('pk', 'size'), linea=('linea', 'count'), sbro=('sbr_linea', 'count'),
                                                          espn=('espn_linea', 'count'), mm2025=('mm_linea', 'count') if 'mm_linea' in J else ('pk', 'size'),
                                                          tiempo_of=('of_vel', 'count'), power=('pw_T2M', 'count'), previsto=('fc_wind_speed_10m', 'count'),
                                                          ump=('ump', 'count'), box=('l_bp3', 'count')).to_string())
# ------------------------------------------------------------------ orientación del campo
O = orientacion(J)
O['dif'] = ((O.orient - O.azimut.astype(float) + 180) % 360 - 180)
print('\n=== Orientación home→CF deducida (viento medido POWER vs etiqueta oficial) frente al azimut de StatsAPI')
print(O.sort_values('n', ascending=False).head(40).to_string())
# orientación de trabajo: la deducida si es fiable (R ≥ 0,3 y n ≥ 150), si no el azimut de StatsAPI
ORI = {v: (r.orient if (r.R >= 0.3 and r.n >= 150) else float(r.azimut)) for v, r in O.iterrows() if pd.notna(r.azimut) or r.R >= 0.3}
json.dump({str(int(k)): round(float(v), 1) for k, v in ORI.items() if pd.notna(v)}, open(os.path.join(AQUI, 'orientacion_estadios.json'), 'w'), indent=0)
J['ori'] = J.venue.map(ORI).astype(float)
J['ori'] = J.ori.fillna(pd.to_numeric(J.v_azimut, errors='coerce'))
# componente del viento PREVISTO hacia el CF (+ fuera, − dentro) y del viento MEDIDO de POWER
J['fc_out'] = J.fc_wind_speed_10m * np.cos(np.radians((J.fc_wind_direction_10m + 180) - J.ori))
J['pw_out'] = J.pw_WS10M * 2.237 * np.cos(np.radians((J.pw_WD10M + 180) - J.ori))
J.loc[J.cubierto | (J.v_techo.fillna('').str.lower() == 'dome'), ['fc_out', 'pw_out', 'of_out']] = 0.0
ab = ~J.cubierto
print('\nconcordancia viento oficial vs previsto (aire libre, 2022+): corr(of_out, fc_out) =',
      round(J.loc[ab & J.fc_out.notna() & J.of_out.notna(), ['of_out', 'fc_out']].corr().iloc[0, 1], 3),
      '· corr(of_out, pw_out) =', round(J.loc[ab & J.pw_out.notna() & J.of_out.notna(), ['of_out', 'pw_out']].corr().iloc[0, 1], 3),
      '· corr(temp oficial, prevista) =', round(J.loc[ab & J.fc_temp_f.notna(), ['w_temp', 'fc_temp_f']].corr().iloc[0, 1], 3))
# variables «de apuesta»: previsión si existe (2022+), si no el dato oficial de la hora del partido (proxy de una buena previsión)
J['v_out'] = J.fc_out.where(J.fc_out.notna(), J.of_out)
J['v_temp'] = J.fc_temp_f.where(J.fc_temp_f.notna(), J.w_temp)
J['v_dens'] = J.fc_densidad.where(J.fc_densidad.notna(), J.densidad)
J['v_hum'] = J.fc_relative_humidity_2m.where(J.fc_relative_humidity_2m.notna(), J.pw_RH2M)
J['v_lluvia'] = J.fc_precipitation.where(J.fc_precipitation.notna(), J.pw_PRECTOTCORR)
J['wrigley'] = J.v_nombre.fillna('').str.contains('Wrigley')
J['coors'] = J.v_nombre.fillna('').str.contains('Coors')
J['ratio_f5'] = J.f5 / J.linea

# ------------------------------------------------------------------ 1) efecto físico frente a la media y a la línea
def tabla(m, nombre, cats):
    filas = []
    for et, mm in cats:
        g = J[m & mm]
        gl = g[g.linea.notna()]
        filas.append(dict(tramo=et, n=len(g), carreras=g.runs.mean(), vs_media=g.res_media.mean(), f5=g.f5.mean(),
                          n_linea=len(gl), linea=gl.linea.mean(), vs_linea=gl.res_linea.mean(),
                          p_mas=(gl.runs > gl.linea).sum() / max(1, ((gl.runs != gl.linea)).sum()),
                          f5_vs_linea=(gl.f5 - 0.53 * gl.linea).mean()))
    print(f'\n--- {nombre}'); print(pd.DataFrame(filas).to_string(index=False, float_format='{:.3f}'.format))


base = J.n_ent >= 9
print('\n=== 1) EFECTO FÍSICO (todos los partidos 2010-2026 de 9+ entradas; vs_media = carreras − media de la temporada hasta ese día;'
      ' vs_linea = carreras − línea de cierre; p_mas = % de más sin push; f5_vs_linea = carreras en 5 entradas − 0,53·línea)')
vo = J.of_out
tabla(base & ab & J.of_vel.notna(), 'Viento OFICIAL hacia el CF (mph, + fuera / − dentro), aire libre',
      [('≤ −12', vo <= -12), ('−12…−8', (vo > -12) & (vo <= -8)), ('−8…−4', (vo > -8) & (vo <= -4)), ('−4…4', (vo > -4) & (vo < 4)),
       ('4…8', (vo >= 4) & (vo < 8)), ('8…12', (vo >= 8) & (vo < 12)), ('≥ 12', vo >= 12)])
tabla(base & ab & J.wrigley, 'WRIGLEY: viento oficial hacia el CF',
      [('≤ −10', vo <= -10), ('−10…−5', (vo > -10) & (vo <= -5)), ('−5…5', (vo > -5) & (vo < 5)), ('5…10', (vo >= 5) & (vo < 10)),
       ('≥ 10', vo >= 10)])
fo = J.fc_out
tabla(base & ab & fo.notna(), 'Viento PREVISTO hacia el CF (Open-Meteo, 2022-2026), aire libre',
      [('≤ −10', fo <= -10), ('−10…−5', (fo > -10) & (fo <= -5)), ('−5…5', (fo > -5) & (fo < 5)), ('5…10', (fo >= 5) & (fo < 10)), ('≥ 10', fo >= 10)])
tabla(base & ab & J.wrigley & fo.notna(), 'WRIGLEY: viento PREVISTO',
      [('≤ −8', fo <= -8), ('−8…−3', (fo > -8) & (fo <= -3)), ('−3…3', (fo > -3) & (fo < 3)), ('3…8', (fo >= 3) & (fo < 8)), ('≥ 8', fo >= 8)])
tt = J.w_temp
tabla(base & ab & tt.notna(), 'Temperatura oficial (°F), aire libre',
      [('< 50', tt < 50), ('50-59', (tt >= 50) & (tt < 60)), ('60-69', (tt >= 60) & (tt < 70)), ('70-79', (tt >= 70) & (tt < 80)),
       ('80-89', (tt >= 80) & (tt < 90)), ('≥ 90', tt >= 90)])
dd = J.densidad
q = dd[base & ab].quantile([.1, .3, .7, .9]).values
tabla(base & ab & dd.notna(), 'Densidad del aire (POWER) por deciles (sin Coors)' ,
      [(f'< {q[0]:.3f}', (dd < q[0]) & ~J.coors), ('10-30 %', (dd >= q[0]) & (dd < q[1]) & ~J.coors), ('30-70 %', (dd >= q[1]) & (dd < q[2]) & ~J.coors),
       ('70-90 %', (dd >= q[2]) & (dd < q[3]) & ~J.coors), (f'≥ {q[3]:.3f}', (dd >= q[3]) & ~J.coors), ('Coors', J.coors)])
hh = J.pw_RH2M
tabla(base & ab & hh.notna(), 'Humedad relativa (POWER, %)', [('< 40', hh < 40), ('40-60', (hh >= 40) & (hh < 60)), ('60-80', (hh >= 60) & (hh < 80)), ('≥ 80', hh >= 80)])
ll = J.pw_PRECTOTCORR
tabla(base & ab & ll.notna(), 'Lluvia a la hora del partido (POWER, mm/h) y condición oficial',
      [('0', ll < 0.05), ('0,05-0,5', (ll >= 0.05) & (ll < 0.5)), ('≥ 0,5', ll >= 0.5), ('oficial: lluvia/llovizna', J.lluvia_of)])
tabla(base & J.techo_movil, 'Estadios con techo móvil', [('techo cerrado', J.cubierto), ('techo abierto', ~J.cubierto)])
tabla(base, 'Cubierto vs aire libre (todos)', [('cubierto/domo', J.cubierto), ('aire libre', ~J.cubierto)])
uq = J.loc[base & (J.ump_n >= 50), 'ump_lin'].quantile([.1, .25, .75, .9]).values
um = J.ump_lin; un = J.ump_n >= 50
tabla(base & un, 'Árbitro de home: (carreras − línea) en sus partidos anteriores, encogido (≥50 previos)',
      [('≤ p10', um <= uq[0]), ('p10-25', (um > uq[0]) & (um <= uq[1])), ('p25-75', (um > uq[1]) & (um < uq[2])), ('p75-90', (um >= uq[2]) & (um < uq[3])), ('≥ p90', um >= uq[3])])
bq = J.loc[base, 'bp3'].quantile([.1, .5, .9]).values
tabla(base & J.l_bp3.notna(), 'Bullpen: lanzamientos de relevistas de ambos equipos en los 3 días previos',
      [(f'≤ {bq[0]:.0f}', J.bp3 <= bq[0]), ('p10-50', (J.bp3 > bq[0]) & (J.bp3 <= bq[1])), ('p50-90', (J.bp3 > bq[1]) & (J.bp3 < bq[2])), (f'≥ {bq[2]:.0f}', J.bp3 >= bq[2])])
tabla(base, 'Día después de noche / entradas extra ayer',
      [('partido de día tras noche (alguno)', J.dia_tras_noche == 1), ('día tras noche (ambos)', J.dia_tras_noche_ambos == 1),
       ('resto de partidos de día', (J.dn == 'day') & (J.dia_tras_noche == 0)), ('entradas extra ayer (alguno)', J.extra_ayer == 1),
       ('sin extra ayer', J.extra_ayer == 0)])

# regresión: residuo frente a la línea con todas las variables a la vez (solo informativo)
try:
    X = J[base & J.linea.notna() & ab].copy()
    X = X[X.of_out.notna() & X.w_temp.notna()]
    cols = ['of_out', 'w_temp', 'ump_lin', 'bp3', 'dia_tras_noche', 'extra_ayer']
    X = X.dropna(subset=cols)
    A = np.column_stack([np.ones(len(X))] + [X[c].values for c in cols])
    beta, *_ = np.linalg.lstsq(A, X.res_linea.values, rcond=None)
    res = X.res_linea.values - A @ beta
    se = np.sqrt(np.diag(np.linalg.inv(A.T @ A)) * res.var(ddof=A.shape[1]))
    print('\nRegresión carreras − línea (aire libre, n=%d):' % len(X))
    for c, b, s in zip(['const'] + cols, beta, se):
        print(f'  {c:16s} {b:+.4f}  (t {b / s:+.2f})')
except Exception as e:
    print('regresión falló', e)

# ------------------------------------------------------------------ 2) comité con cuotas reales
U = J[J.linea.notna() & J.c_mas.notna() & J.c_menos.notna() & (J.n_ent >= 1)].copy()
U = U[(U.c_mas > 1.4) & (U.c_mas < 3) & (U.c_menos > 1.4) & (U.c_menos < 3)]
U['fecha_d'] = pd.to_datetime(U.fecha)
c1, c2 = cortes(U.fecha_d)
print(f'\n=== 2) COMITÉ con cuotas reales de cierre: universo {len(U)} partidos · ENTRENO < {pd.Timestamp(c1).date()} ≤ ELEGIR < {pd.Timestamp(c2).date()} ≤ CIEGO')
print('fuente por fase:', U.groupby([np.where(U.fecha_d < c1, '1entreno', np.where(U.fecha_d < c2, '2elegir', '3ciego')), 'fuente']).size().to_dict())
mas_gana = (U.runs > U.linea).astype(float); push = U.runs == U.linea
men_gana = (U.runs < U.linea).astype(float)
cm = np.where(push, 1.0, U.c_mas); cn = np.where(push, 1.0, U.c_menos)
gm = np.where(push, 1.0, mas_gana); gn = np.where(push, 1.0, men_gana)
print('base: más ROI %.3f · menos ROI %.3f · margen medio %.3f' % (resumen(gm, cm)[1], resumen(gn, cn)[1], (1 / U.c_mas + 1 / U.c_menos - 1).mean()))
ent = U.fecha_d < c1
abU = ~U.cubierto
qd = U.loc[ent & abU, 'v_dens'].quantile([.1, .2, .8, .9]).values
qb = U.loc[ent, 'bp3'].quantile([.8, .9, .1, .2]).values
qu = U.loc[ent & (U.ump_n >= 50), 'ump_lin'].quantile([.1, .2, .8, .9]).values
FAM = {
    'viento_fuera': [(f'≥{k}', abU & (U.v_out >= k)) for k in (5, 8, 10, 12, 15)],
    'viento_dentro': [(f'≤-{k}', abU & (U.v_out <= -k)) for k in (5, 8, 10, 12)],
    'wrigley_fuera': [(f'≥{k}', U.wrigley & abU & (U.v_out >= k)) for k in (5, 8, 10, 12)],
    'wrigley_dentro': [(f'≤-{k}', U.wrigley & abU & (U.v_out <= -k)) for k in (5, 8, 10)],
    'calor': [(f'≥{k}F', abU & (U.v_temp >= k)) for k in (80, 85, 90, 95)],
    'frio': [(f'≤{k}F', abU & (U.v_temp <= k)) for k in (60, 55, 50, 45)],
    'densidad_baja': [('p10', abU & (U.v_dens <= qd[0]) & ~U.coors), ('p20', abU & (U.v_dens <= qd[1]) & ~U.coors)],
    'densidad_alta': [('p80', abU & (U.v_dens >= qd[2])), ('p90', abU & (U.v_dens >= qd[3]))],
    'humedad_alta': [(f'≥{k}%', abU & (U.v_hum >= k)) for k in (70, 80, 90)],
    'lluvia': [(f'>{k}mm', abU & (U.v_lluvia > k)) for k in (0.1, 0.5, 1.0)],
    'techo_cerrado': [('movil cerrado', U.techo_movil & U.cubierto)],
    'techo_abierto': [('movil abierto', U.techo_movil & ~U.cubierto)],
    'arbitro_alto': [(f'≥{n}', (U.ump_n >= 50) & (U.ump_lin >= q)) for n, q in (('p80', qu[2]), ('p90', qu[3]))],
    'arbitro_bajo': [(f'≤{n}', (U.ump_n >= 50) & (U.ump_lin <= q)) for n, q in (('p20', qu[1]), ('p10', qu[0]))],
    'bullpen_cansado': [('p80', U.bp3 >= qb[0]), ('p90', U.bp3 >= qb[1])],
    'bullpen_fresco': [('p20', U.bp3 <= qb[3]), ('p10', U.bp3 <= qb[2])],
    'dia_tras_noche': [('alguno', U.dia_tras_noche == 1), ('ambos', U.dia_tras_noche_ambos == 1)],
    'extra_ayer': [('alguno', U.extra_ayer == 1)],
    'fuera_y_calor': [(f'≥{k}mph y ≥80F', abU & (U.v_out >= k) & (U.v_temp >= 80)) for k in (5, 8, 10)],
    'dentro_y_frio': [(f'≤-{k}mph y ≤60F', abU & (U.v_out <= -k) & (U.v_temp <= 60)) for k in (5, 8)],
}
filas = []
apuestas = {}
for fam, vs in FAM.items():
    for var, m in vs:
        m = np.asarray(m.fillna(False) if hasattr(m, 'fillna') else m, bool)
        for lado, g, c in (('más', gm, cm), ('menos', gn, cn)):
            r = evaluar(U.fecha_d.values[m], g[m], c[m], c1, c2)
            filas.append(dict(familia=f'{fam}→{lado}', variante=var, **r))
            apuestas[(f'{fam}→{lado}', var)] = (U.fecha_d.values[m], g[m], c[m], U.pk.values[m])
R = informe(filas, 'Comité MLB físico (totales de partido, cuota real de cierre de la casa; ambos lados de cada variante)')
R.to_csv(os.path.join(AQUI, 'resultados_comite.csv'), index=False)
print('\nTodas las variantes (ROI por fase):')
print(R[['familia', 'variante', 'n', 'roi', 'n_e', 'roi_e', 'z_e', 'n_l', 'roi_l', 'z_l', 'n_c', 'roi_c', 'z_c', 'pasa', 'aprueba']].to_string(index=False, float_format='{:.3f}'.format))

# ------------------------------------------------------------------ 3) Kalshi 2025-26 (ask real) — contraste de las familias principales
kf = os.path.join(D, 'kalshi_mlb.jsonl.gz')
if os.path.exists(kf):
    Kd = pd.DataFrame([json.loads(l) for l in gzip.open(kf, 'rt')])
    print('\n=== 3) Kalshi: mercados MLB liquidados', len(Kd), '· por serie', Kd.serie.value_counts().to_dict())
    Kd = Kd[Kd.ask.notna() & Kd.bid.notna() & (Kd.ask > 0) & (Kd.bid > 0) & (Kd.ask - Kd.bid <= 0.10) & (Kd.vol_pre.fillna(0) >= 20)]
    print('con bid/ask previo, horquilla ≤0,10 y volumen previo ≥20:', len(Kd), Kd.serie.value_counts().to_dict())
    for serie, g in Kd.groupby('serie'):
        g = g.copy(); g['mid'] = (g.ask + g.bid) / 2
        g = g.loc[(g.mid - 0.5).abs().groupby(g.pk).idxmin()]   # una línea por partido: la más cercana al 50 %
        g = g.merge(J[['pk', 'v_out', 'v_temp', 'cubierto', 'wrigley', 'ump_lin', 'ump_n', 'bp3', 'dia_tras_noche', 'runs', 'f5', 'fecha']], on='pk', how='left')
        fee = lambda p: np.ceil(0.07 * p * (1 - p) * 100) / 100
        g['c_si'] = 1 / (g.ask + fee(g.ask)); g['c_no'] = 1 / ((1 - g.bid) + fee(1 - g.bid))
        g['g_si'] = (g.res == 'yes').astype(float); g['g_no'] = 1 - g.g_si
        print(f'\n-- {serie}: {len(g)} partidos · «sí» (más) ROI {resumen(g.g_si, g.c_si)[1]:+.3f} · «no» (menos) ROI {resumen(g.g_no, g.c_no)[1]:+.3f}'
              f' · títulos ej.: {g.titulo.iloc[0]!r}')
        ab2 = g.cubierto == False
        for nombre, m, lado in (('viento fuera ≥8', ab2 & (g.v_out >= 8), 'si'), ('viento fuera ≥10', ab2 & (g.v_out >= 10), 'si'),
                                ('viento dentro ≤−8', ab2 & (g.v_out <= -8), 'no'), ('viento dentro ≤−10', ab2 & (g.v_out <= -10), 'no'),
                                ('calor ≥85F', ab2 & (g.v_temp >= 85), 'si'), ('frío ≤55F', ab2 & (g.v_temp <= 55), 'no'),
                                ('Wrigley fuera ≥5', g.wrigley & (g.v_out >= 5), 'si'), ('Wrigley dentro ≤−5', g.wrigley & (g.v_out <= -5), 'no'),
                                ('árbitro alto', (g.ump_n >= 50) & (g.ump_lin >= qu[3]), 'si'), ('árbitro bajo', (g.ump_n >= 50) & (g.ump_lin <= qu[0]), 'no'),
                                ('día tras noche', g.dia_tras_noche == 1, 'no')):
            m = m.fillna(False).values
            for ld in ('si', 'no'):
                n, roi, z = resumen(g['g_' + ld].values[m], g['c_' + ld].values[m])
                print(f'   {nombre:22s} compra «{ld}»{" (teoría)" if ld == lado else "          "} n {n:4d} ROI {roi:+.3f} z {z:+.2f}')
else:
    print('\n(sin datos de Kalshi)')

# ------------------------------------------------------------------ 4) 1.ª mitad (F5): efecto frente a la línea del partido
print('\n=== 4) F5 (5 primeras entradas): no hay líneas F5 históricas gratis; efecto frente a 0,53·línea del partido')
U5 = J[J.linea.notna() & J.f5.notna()]
k = (U5.f5.sum() / U5.linea.sum())
print(f'proporción media F5/línea: {k:.3f} (n {len(U5)})')
for nombre, m in (('viento fuera ≥10 (oficial)', ab & (J.of_out >= 10)), ('viento dentro ≤−10 (oficial)', ab & (J.of_out <= -10)),
                  ('calor ≥90F', ab & (J.w_temp >= 90)), ('frío ≤50F', ab & (J.w_temp <= 50)),
                  ('árbitro ≥p90', (J.ump_n >= 50) & (J.ump_lin >= uq[3])), ('árbitro ≤p10', (J.ump_n >= 50) & (J.ump_lin <= uq[0])),
                  ('bullpen ≥p90', J.bp3 >= bq[2]), ('día tras noche', J.dia_tras_noche == 1)):
    g = J[m & J.linea.notna() & J.f5.notna()]
    print(f'  {nombre:30s} n {len(g):5d}  F5 − {k:.3f}·línea = {(g.f5 - k * g.linea).mean():+.3f}  · partido − línea = {g.res_linea.mean():+.3f}'
          f'  · cuota de F5 en el partido: {((g.f5 - k * g.linea).mean() / max(1e-9, g.res_linea.mean())) if abs(g.res_linea.mean()) > 0.02 else float("nan"):.2f}')
J.to_parquet(os.path.join(D, 'tabla_mlb.parquet')) if os.environ.get('GUARDAR') else None
