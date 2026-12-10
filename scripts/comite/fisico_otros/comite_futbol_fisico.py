"""Fútbol América (football-data «new»: Brasileirão, Liga MX, MLS, Argentina 2012-2026, cierre Pinnacle o media):
altitud, viajes largos, husos horarios, césped artificial (MLS) y calor (NASA POWER, opcional).
Solo 1X2 (los ficheros «new» no traen goles/totales/hándicap ni descanso): el calor → «menos» se aproxima con el empate.
Uso: python3 -I comite_futbol_fisico.py <dir fdnew> [tiempo_fisico.json.gz]"""
import sys, os, json, gzip, glob
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sedes import SEDES, CESPED_ARTIFICIAL
from metodo import evaluar, cortes, informe
FD = sys.argv[1]; TIEMPO = sys.argv[2] if len(sys.argv) > 2 else None
F = []
for f in sorted(glob.glob(os.path.join(FD, '*.csv'))):
    d = pd.read_csv(f, encoding='utf-8-sig'); d = d.loc[:, ~d.columns.str.startswith('Unnamed')]; d['pais'] = os.path.basename(f)[:3]; F.append(d)
F = pd.concat(F, ignore_index=True).dropna(subset=['HG', 'AG'])
F['fecha'] = pd.to_datetime(F.Date, dayfirst=True)
# hora del fichero = hora del Reino Unido → UTC → hora solar local (UTC + lon/15)
uk = pd.to_datetime(F.Date + ' ' + F.Time.fillna('20:00'), dayfirst=True, errors='coerce')
F['utc'] = uk.dt.tz_localize('Europe/London', ambiguous='NaT', nonexistent='NaT').dt.tz_convert('UTC').dt.tz_localize(None)
for lado, col in (('l', 'Home'), ('v', 'Away')):
    s = [SEDES[p].get(t) for p, t in zip(F.pais, F[col])]
    F['lat_' + lado] = [x[0] if x else np.nan for x in s]; F['lon_' + lado] = [x[1] if x else np.nan for x in s]; F['alt_' + lado] = [x[2] if x else np.nan for x in s]
F = F.dropna(subset=['lat_l', 'lat_v']).copy()
la1, lo1, la2, lo2 = map(np.radians, (F.lat_l, F.lon_l, F.lat_v, F.lon_v))
F['km'] = 6371 * 2 * np.arcsin(np.sqrt(np.sin((la2 - la1) / 2) ** 2 + np.cos(la1) * np.cos(la2) * np.sin((lo2 - lo1) / 2) ** 2))
F['dalt'] = F.alt_l - F.alt_v
F['dlon'] = F.lon_l - F.lon_v   # >0: el visitante viene del oeste
F['hora'] = (F.utc.dt.hour + F.utc.dt.minute / 60 + F.lon_l / 15) % 24
F['art_l'] = [int(t in CESPED_ARTIFICIAL and f.year >= CESPED_ARTIFICIAL[t]) for t, f in zip(F.Home, F.fecha)]
F['art_v'] = [int(t in CESPED_ARTIFICIAL and f.year >= CESPED_ARTIFICIAL[t]) for t, f in zip(F.Away, F.fecha)]
for s, c in (('H', 'PSCH'), ('D', 'PSCD'), ('A', 'PSCA')):
    ps, av = pd.to_numeric(F[c], errors='coerce'), pd.to_numeric(F['AvgC' + s], errors='coerce')
    F['c' + s] = ps.where(ps > 1, av)
F = F.dropna(subset=['cH', 'cD', 'cA']).copy()
inv = 1 / F[['cH', 'cD', 'cA']]; F[['pH', 'pD', 'pA']] = (inv.T / inv.sum(axis=1)).T.values
F['res'] = np.where(F.HG > F.AG, 'H', np.where(F.HG == F.AG, 'D', 'A'))
F['goles'] = F.HG + F.AG
if TIEMPO and os.path.exists(TIEMPO):
    T = json.load(gzip.open(TIEMPO, 'rt'))['tiempo']
    kk = [f'{round(a * 2) / 2},{round(b * 2) / 2}' for a, b in zip(F.lat_l, F.lon_l)]
    w = [T.get(k, {}).get(f.strftime('%Y-%m-%d')) for k, f in zip(kk, F.fecha)]
    F['tmax'] = [x[0] if x else np.nan for x in w]; F['tmin'] = [x[1] if x else np.nan for x in w]
    F['dew'] = [x[2] if x else np.nan for x in w]; F['rh'] = [x[3] if x else np.nan for x in w]
else:
    F['tmax'] = F['dew'] = F['rh'] = F['tmin'] = np.nan
print('partidos', len(F), F.groupby('pais').size().to_dict(), '· con tiempo', int(F.tmax.notna().sum()))
print('hora local solar: ', F.groupby(pd.cut(F.hora, [0, 12, 15, 17, 19, 21, 24])).size().to_dict())
C1, C2 = cortes(F.fecha.values)
print('cortes', str(C1)[:10], str(C2)[:10])
base = F.groupby('pais').agg(n=('res', 'size'), local=('res', lambda x: (x == 'H').mean()), empate=('res', lambda x: (x == 'D').mean()),
                             pL=('pH', 'mean'), pE=('pD', 'mean'), goles=('goles', 'mean'))
print('base por liga:\n', base.round(3))

V = []   # (familia, variante, máscara)
ligas = {'BRA': F.pais == 'BRA', 'MEX': F.pais == 'MEX', 'USA': F.pais == 'USA', 'ARG': F.pais == 'ARG', 'todas': F.pais.notna()}
# altitud
for u in (800, 1000, 1500, 2000):
    V.append(('altitud', f'MEX local {u} m más alto', (F.pais == 'MEX') & (F.dalt >= u)))
    V.append(('altitud', f'todas local {u} m más alto', F.dalt >= u))
V.append(('altitud', 'MEX local ≥2200 m vs visitante <1000 m', (F.pais == 'MEX') & (F.alt_l >= 2200) & (F.alt_v < 1000)))
V.append(('altitud', 'MEX Toluca/Pachuca vs visitante <1000 m', (F.pais == 'MEX') & (F.alt_l >= 2400) & (F.alt_v < 1000)))
V.append(('altitud', 'MLS Colorado/RSL vs visitante <500 m', (F.pais == 'USA') & (F.alt_l >= 1300) & (F.alt_v < 500)))
V.append(('altitud_inv', 'MEX visitante de altura (≥1500 m más) a nivel del mar', (F.pais == 'MEX') & (F.dalt <= -1500)))
# viajes
for lg, m in ligas.items():
    for km in (1000, 1500, 2000, 2500, 3000, 3500):
        V.append(('viaje', f'{lg} visitante ≥{km} km', m & (F.km >= km)))
    V.append(('viaje_corto', f'{lg} derbi <50 km', m & (F.km < 50)))
V.append(('husos', 'MLS visitante del oeste ≥2 husos (≥30° lon)', (F.pais == 'USA') & (F.dlon >= 30)))
V.append(('husos', 'MLS visitante del este ≥2 husos', (F.pais == 'USA') & (F.dlon <= -30)))
V.append(('husos', 'MLS visitante del este ≥2 husos y hora local ≥19', (F.pais == 'USA') & (F.dlon <= -30) & (F.hora >= 19)))
V.append(('husos', 'MLS visitante del oeste ≥2 husos y hora local <17', (F.pais == 'USA') & (F.dlon >= 30) & (F.hora < 17)))
# césped artificial
V.append(('cesped', 'MLS local en artificial vs visitante de césped natural', (F.pais == 'USA') & (F.art_l == 1) & (F.art_v == 0)))
V.append(('cesped', 'MLS local de natural vs visitante de artificial', (F.pais == 'USA') & (F.art_l == 0) & (F.art_v == 1)))
V.append(('cesped', 'MLS artificial + viaje ≥2000 km', (F.pais == 'USA') & (F.art_l == 1) & (F.art_v == 0) & (F.km >= 2000)))
# calor
tarde = (F.hora >= 11) & (F.hora < 18)
for lg in ('BRA', 'MEX', 'USA', 'ARG', 'todas'):
    for t in (28, 30, 32, 34):
        V.append(('calor', f'{lg} tmax ≥{t} y partido de día', ligas[lg] & (F.tmax >= t) & tarde))
    V.append(('calor', f'{lg} bochorno (punto de rocío ≥22) de día', ligas[lg] & (F.dew >= 22) & tarde))
    V.append(('calor', f'{lg} tmax ≥30 y visitante ≥1000 km', ligas[lg] & (F.tmax >= 30) & (F.km >= 1000)))
    V.append(('calor', f'{lg} visitante de clima frío (≥10° lat más al sur/norte) y tmax ≥30', ligas[lg] & (F.tmax >= 30) & ((F.lat_v - F.lat_l).abs() >= 10)))
filas, base_rows = [], []
for fam, var, m in V:
    s = F[m.fillna(False)]
    if len(s) < 60: continue
    base_rows.append(dict(familia=fam, variante=var, n=len(s), local=(s.res == 'H').mean(), impl_local=s.pH.mean(), empate=(s.res == 'D').mean(),
                          impl_empate=s.pD.mean(), visit=(s.res == 'A').mean(), impl_visit=s.pA.mean(), goles=s.goles.mean(), goles_liga=F.loc[F.pais.isin(s.pais.unique()), 'goles'].mean()))
    for lado, cu in (('H', 'cH'), ('D', 'cD'), ('A', 'cA')):
        r = evaluar(s.fecha.values, (s.res == lado).values, s[cu].values, C1, C2)
        filas.append(dict(familia=fam, variante=f'{var} → {dict(H="local", D="empate", A="visitante")[lado]}', **r))
with pd.option_context('display.width', 250, 'display.max_rows', 300, 'display.float_format', '{:.3f}'.format, 'display.max_colwidth', 70):
    print('\nTASAS BASE (real vs implícita en el cierre sin margen):\n', pd.DataFrame(base_rows).to_string(index=False))
informe(filas, 'FÚTBOL AMÉRICA físico')
