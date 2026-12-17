"""Top 10 mundial, puntos 5-7 (MLB): nubosidad en partidos de día, jet lag hacia el este (Song, PNAS 2017) y crepúsculo.
Base: tabla_mlb.parquet de scripts/comite/mlb_fisico (StatsAPI 2010-2026 + SBRO cierre 2010-21 + ESPN cierre 2019-26, con
cuotas reales de más/menos). Ganador: cuota de cierre real de SBRO (columna Close) y de ESPN (moneyLine del proveedor
preferido: Bet365 si está). Nubes: condición oficial de StatsAPI al inicio (Sunny/Clear/Partly Cloudy/Cloudy/Overcast),
Open-Meteo previsión archivada 2022-26 (cloud_cover a la hora del partido = lo que se sabía antes), ERA5 2010-21 (medido,
como sustituto de la previsión) y NASA POWER (contraste). Ponches por partido (boxscore) solo para medir el efecto.
Reparto cronológico de los partidos con línea: ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 %.
Uso: python3 -I mlb_mundial.py <tabla_mlb.parquet> <dir_sbr_xlsx> <espn_odds.jsonl.gz> [dir_nubes]"""
import sys, os, json, gzip, glob, math
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import Comite, ganancia, etapas, zr, fmt

TAB, DSBR, ESPN = sys.argv[1:4]
DN = sys.argv[4] if len(sys.argv) > 4 else None
J = pd.read_parquet(TAB)
J = J[J.tipo == 'R'].copy() if os.environ.get('SOLO_REGULAR') else J.copy()
J = J.sort_values('t').reset_index(drop=True)

# ------------------------------------------------------------------ cuotas de ganador
SBR_ID = {'ARI': 109, 'ATL': 144, 'BAL': 110, 'BOS': 111, 'BRS': 111, 'CUB': 112, 'CHC': 112, 'CWS': 145, 'CIN': 113, 'CLE': 114,
          'COL': 115, 'DET': 116, 'HOU': 117, 'KAN': 118, 'LAA': 108, 'LOS': 119, 'LAD': 119, 'MIA': 146, 'MIL': 158, 'MIN': 142,
          'NYM': 121, 'NYY': 147, 'OAK': 133, 'PHI': 143, 'PIT': 134, 'SDG': 135, 'SEA': 136, 'SFO': 137, 'SFG': 137, 'STL': 138,
          'TAM': 139, 'TEX': 140, 'TOR': 141, 'WAS': 120}


def am2dec(a):
    try:
        a = float(a)
    except Exception:
        return np.nan
    if not np.isfinite(a) or abs(a) < 100:
        return np.nan
    return 1 + (a / 100 if a > 0 else 100 / -a)


fil = []
for f in sorted(glob.glob(os.path.join(DSBR, '*.xlsx'))):
    y = int(os.path.basename(f)[:4]); d = pd.read_excel(f).reset_index(drop=True)
    for i in range(0, len(d) - 1, 2):
        v, h = d.iloc[i], d.iloc[i + 1]
        if str(v.VH) not in ('V', 'N') or str(h.VH) not in ('H', 'N'):
            continue
        md = int(v.Date)
        fil.append(dict(fecha=f'{y}-{md // 100:02d}-{md % 100:02d}', loc_id=SBR_ID.get(str(h.Team)), ml_l_s=am2dec(h.Close), ml_v_s=am2dec(v.Close)))
s = pd.DataFrame(fil); s['orden'] = s.groupby(['fecha', 'loc_id']).cumcount()
J = J.merge(s, on=['fecha', 'loc_id', 'orden'], how='left')
J.loc[J.sbr_descuadre.fillna(False).astype(bool), ['ml_l_s', 'ml_v_s']] = np.nan
PREF = ['Bet365', 'ESPN BET', 'DraftKings', 'Caesars Sportsbook (New Jersey)', 'MGM', 'Unibet', 'Westgate', 'Caesars Sportsbook', 'DraftKings (old)', 'consensus']
em = {}
for l in gzip.open(ESPN, 'rt'):
    r = json.loads(l); cand = {}
    for it in r.get('odds') or []:
        p = (it.get('provider') or {}).get('name') or ''
        if 'Live' in p:
            continue
        a, b = (it.get('homeTeamOdds') or {}).get('moneyLine'), (it.get('awayTeamOdds') or {}).get('moneyLine')
        if a and b:
            cand[p] = (am2dec(a), am2dec(b))
    if cand:
        p = next((p for p in PREF if p in cand), sorted(cand)[0]); em[str(r['id'])] = cand[p]
ek = J.espn_id.astype(str).str.replace(r'\.0$', '', regex=True)
J['ml_l_e'] = ek.map(lambda k: em.get(k, (np.nan, np.nan))[0]); J['ml_v_e'] = ek.map(lambda k: em.get(k, (np.nan, np.nan))[1])
J['ml_l'] = J.ml_l_s.fillna(J.ml_l_e); J['ml_v'] = J.ml_v_s.fillna(J.ml_v_e)
ok = (1 / J.ml_l + 1 / J.ml_v).between(1.0, 1.12)
J.loc[~ok, ['ml_l', 'ml_v']] = np.nan
J['gana_l'] = (J.rl > J.rv).astype(float)
print(f'partidos {len(J)} · con total y cuotas {int((J.linea.notna() & J.c_mas.notna()).sum())} · con ganador a cuota real {int(J.ml_l.notna().sum())}')

# ------------------------------------------------------------------ pérdidas/ganancias por mercado
mt = J.runs - J.linea
J['p_menos'] = ganancia(np.where(mt < 0, 1, np.where(mt > 0, 0, np.nan)), J.c_menos)
J['p_mas'] = ganancia(np.where(mt > 0, 1, np.where(mt < 0, 0, np.nan)), J.c_mas)
J['p_ml_l'] = ganancia(J.gana_l, J.ml_l); J['p_ml_v'] = ganancia(1 - J.gana_l, J.ml_v)
base = J.linea.notna() & J.c_mas.notna()
J['et'] = -1
e, c1, c2 = etapas(J.t[base | J.ml_l.notna()].values)
J.loc[base | J.ml_l.notna(), 'et'] = e
print(f'ENTRENO < {str(c1)[:10]} ≤ ELEGIR < {str(c2)[:10]} ≤ CIEGO')
aire = ~J.cubierto & (J.v_techo.fillna('') != 'Dome')

# ponches (solo efecto)
if DN and os.path.exists(os.path.join(DN, 'ks.jsonl.gz')):
    K = pd.DataFrame([json.loads(l) for l in gzip.open(os.path.join(DN, 'ks.jsonl.gz'), 'rt')]).drop_duplicates('pk').set_index('pk')
    for c in ('k_l', 'k_v', 'hr_l', 'hr_v', 'h_l', 'h_v', 'bb_l', 'bb_v', 'pa_l', 'pa_v', 'spk_l', 'spk_v'):
        J[c] = pd.to_numeric(J.pk.map(K[c]), errors='coerce') if c in K else np.nan
    J['ks'] = J.k_l + J.k_v; J['hr'] = J.hr_l + J.hr_v; J['pa'] = J.pa_l + J.pa_v
    J['k_pct'] = J.ks / J.pa; J['spk'] = J.spk_l + J.spk_v
    # frente a la media de la temporada hasta el día anterior
    for c in ('ks', 'hr', 'k_pct', 'runs'):
        J[c + '_res'] = J[c] - J.groupby('temp')[c].transform(lambda x: x.shift().expanding().mean())
else:
    for c in ('ks', 'hr', 'k_pct', 'ks_res', 'hr_res', 'k_pct_res', 'runs_res'):
        J[c] = np.nan
TODOS = []


def efecto(titulo, grupos):
    print(f'\n{titulo}\n  {"grupo":40s} {"n":>6s} {"car-línea":>10s} {"%más":>6s} {"ponches±":>9s} {"K%±":>7s} {"HR±":>6s}')
    for nom, m in grupos:
        x = J[m.fillna(False)]
        r = x.runs - x.linea
        pm = np.mean(r[r != 0] > 0) if (r != 0).sum() else np.nan
        print(f'  {nom:40s} {len(x):6d} {r.mean():+10.3f} {100 * pm:6.1f} {x.ks_res.mean():+9.3f} {100 * x.k_pct_res.mean():+7.2f} {x.hr_res.mean():+6.3f}'
              f'   (z car-línea {r.mean() / r.std() * np.sqrt(r.notna().sum()):+.2f})')


# ================================================================== 1) NUBOSIDAD en partidos de día
dia = aire & (J.dn == 'day')
cond = J.w_cond.fillna('')
desp = cond.isin(['Clear', 'Sunny']); nub = cond.isin(['Cloudy', 'Overcast'])
J['nube'] = np.nan; J['rad'] = np.nan; J['nube_fuente'] = ''
if DN:
    hora = J.t.dt.floor('h')
    key = J.v_lat.round(3).astype(str) + ',' + J.v_lon.round(3).astype(str) + ',' + J.temp.astype(str)
    hk = hora.dt.strftime('%Y-%m-%dT%H:00')
    for nombre, etq in (('nubes_arch.json.gz', 'era5'), ('nubes_prev.json.gz', 'prevision')):   # la previsión manda donde existe
        f = os.path.join(DN, nombre)
        if not os.path.exists(f):
            continue
        FC = json.load(gzip.open(f, 'rt'))
        idx = {k: {t: i for i, t in enumerate(v['time'])} for k, v in FC.items()}
        nv, rv = J.nube.values.copy(), J.rad.values.copy(); fu = J.nube_fuente.values.copy()
        for i, (k, h) in enumerate(zip(key, hk)):
            if k in idx and h in idx[k]:
                x = FC[k]['cloud_cover'][idx[k][h]]
                if x is not None:
                    nv[i] = x; rv[i] = FC[k]['shortwave_radiation'][idx[k][h]] or np.nan; fu[i] = etq
        J['nube'], J['rad'], J['nube_fuente'] = nv, rv, fu
    f = os.path.join(DN, 'nubes_power.json.gz')
    if os.path.exists(f):
        PW = json.load(gzip.open(f, 'rt')); idx = {k: {t: i for i, t in enumerate(v['t'])} for k, v in PW.items()}
        hk2 = hora.dt.strftime('%Y%m%d%H'); pv = np.full(len(J), np.nan)
        for i, (k, h) in enumerate(zip(key, hk2)):
            if k in idx and h in idx[k]:
                x = PW[k].get('CLOUD_AMT', [None] * len(PW[k]['t']))[idx[k][h]]
                pv[i] = x if x is not None and x > -998 else np.nan
        J['nube_power'] = pv
    print('\nnubes por fuente (día, aire libre):', J[dia].nube_fuente.value_counts().to_dict())
    for c in ('nube', 'nube_power'):
        if c in J:
            print(f'  {c}: media por condición oficial ->', J[dia].groupby(cond[dia])[c].mean().round(1).to_dict())
efecto('1) NUBES · efecto en partidos de DÍA al aire libre (carreras − línea de cierre; ponches/K%/HR frente a la media de la temporada)',
       [('día · todos', dia), ('día · oficial Clear/Sunny', dia & desp), ('día · oficial Partly Cloudy', dia & (cond == 'Partly Cloudy')),
        ('día · oficial Cloudy/Overcast', dia & nub), ('día · nube ≤ 20 %', dia & (J.nube <= 20)), ('día · nube 20-80 %', dia & J.nube.between(20.01, 79.99)),
        ('día · nube ≥ 80 %', dia & (J.nube >= 80)), ('noche · oficial Clear (control)', aire & (J.dn == 'night') & (cond == 'Clear')),
        ('noche · oficial Cloudy/Overcast (control)', aire & (J.dn == 'night') & nub)])
C1 = Comite('MLB nubosidad en partidos de día → total de carreras')
V1 = [('oficial Clear/Sunny → menos', dia & desp, 'p_menos'), ('oficial Cloudy/Overcast → más', dia & nub, 'p_mas'),
      ('nube ≤ 20 % → menos', dia & (J.nube <= 20), 'p_menos'), ('nube ≤ 10 % → menos', dia & (J.nube <= 10), 'p_menos'),
      ('nube ≥ 80 % → más', dia & (J.nube >= 80), 'p_mas'), ('nube ≥ 90 % → más', dia & (J.nube >= 90), 'p_mas'),
      ('radiación ≥ 700 W/m² → menos', dia & (J.rad >= 700), 'p_menos'), ('radiación ≤ 250 W/m² → más', dia & (J.rad <= 250), 'p_mas'),
      ('nube ≤ 20 % y ≥ 75 °F → menos', dia & (J.nube <= 20) & (J.w_temp >= 75), 'p_menos'),
      ('nube ≥ 80 % y < 75 °F → más', dia & (J.nube >= 80) & (J.w_temp < 75), 'p_mas'),
      ('oficial Clear/Sunny, línea ≤ 8 → menos', dia & desp & (J.linea <= 8), 'p_menos'),
      ('oficial Clear/Sunny, línea ≥ 9 → menos', dia & desp & (J.linea >= 9), 'p_menos'),
      ('nube ≤ 20 % → más (contraste)', dia & (J.nube <= 20), 'p_mas'), ('nube ≥ 80 % → menos (contraste)', dia & (J.nube >= 80), 'p_menos')]
for nom, m, col in V1:
    C1.var('total de carreras (día, aire libre)', nom, np.where(m.fillna(False), J[col], np.nan), J.et.values)
TODOS.append(C1.informe())
if 'nube' in J and J.nube.notna().any():
    print('  ciego solo con PREVISIÓN archivada (2022-26):')
    for nom, m, col in V1[2:8]:
        mm = m.fillna(False) & (J.nube_fuente == 'prevision') & (J.et == 2)
        print(f'    {nom:40s} {fmt(zr(J[col][mm]))}')

# ================================================================== 2) JET LAG hacia el este (Song et al. 2017)
def huso(lat, lon, venue):
    man = {16: -5, 20: -5, 2701: -6, 5340: -6, 4589: 10, 5010: -5}
    if venue in man:
        return man[venue]
    if lon is None or not np.isfinite(lon):
        return np.nan
    if lon > -50 or lon < -130:
        return round(lon / 15)
    if lon > -86.0: return -5
    if lon > -102.0: return -6
    if lon > -110.0: return -7
    return -8   # Pacífico; Arizona (sin horario de verano) va con el Pacífico durante la temporada


J['tz'] = [huso(a, b, int(v)) if pd.notna(v) else np.nan for a, b, v in zip(J.v_lat, J.v_lon, J.venue)]
# reloj interno de cada equipo: se ajusta 1 h por día hacia el huso donde está (Song: ~1 huso por día)
def relojes(extra):
  reloj, ultimo = {}, {}
  lag = {'l': [], 'v': []}; salto = {'l': [], 'v': []}
  for r in J.itertuples():
      f = pd.Timestamp(r.fecha)
      for lado, eq in (('l', r.loc_id), ('v', r.vis_id)):
          tz = r.tz
          if eq not in reloj or not np.isfinite(tz):
              lag[lado].append(np.nan); salto[lado].append(np.nan)
              if np.isfinite(tz):
                  reloj[eq] = float(tz); ultimo[eq] = (f, tz)
              continue
          fu, tzu = ultimo[eq]
          d = (f - fu).days - (extra if tz != tzu else 0)   # B: el día de llegada no cuenta
          c = reloj[eq]
          if d > 6:      # parón (All-Star, inicio): reloj ya ajustado al último lugar
              c = tzu
          paso = min(abs(tz - c), max(d, 0))
          c = c + np.sign(tz - c) * paso
          lag[lado].append(tz - c)            # + = el reloj del equipo va retrasado: viajó al ESTE y aún no se ha ajustado
          salto[lado].append(tz - tzu)
          reloj[eq] = c; ultimo[eq] = (f, tz)
  return lag, salto


lag, salto = relojes(0)
J['lag_l'], J['lag_v'] = lag['l'], lag['v']; J['salto_l'], J['salto_v'] = salto['l'], salto['v']
lagB, _ = relojes(1)   # modelo B (literal de Song): el día del viaje no cuenta para ajustarse
J['lagB_l'], J['lagB_v'] = lagB['l'], lagB['v']
intl = (J.lag_l.abs() > 4) | (J.lag_v.abs() > 4) | (J.tz.abs() > 9) | (J.tz > -4)
print('\n2) JET LAG · reparto del desfase hacia el este (lag>0):')
print('   local  :', J.lag_l[~intl].round().value_counts().sort_index().to_dict())
print('   visit. :', J.lag_v[~intl].round().value_counts().sort_index().to_dict())
el = lambda k: (J['lag_' + k] >= 1) & ~intl
el2 = lambda k: (J['lag_' + k] >= 2) & ~intl
w = lambda k: (J['lag_' + k] <= -2) & ~intl
solo_l = el('l') & ~el('v'); solo_v = el('v') & ~el('l')
print('   tasa de victorias del local: todos', round(J.gana_l[~intl].mean(), 4), '· local con lag este ≥1', round(J.gana_l[solo_l].mean(), 4),
      f'(n {int(solo_l.sum())})', '· visitante con lag este ≥1', round(J.gana_l[solo_v].mean(), 4), f'(n {int(solo_v.sum())})')
# probabilidad implícita del local sin margen
pi = (1 / J.ml_l) / (1 / J.ml_l + 1 / J.ml_v)
for nom, m in (('local lag este ≥1', solo_l), ('local lag este ≥2', el2('l') & ~el('v')), ('visitante lag este ≥1', solo_v),
               ('visitante lag este ≥2', el2('v') & ~el('l')), ('local lag oeste ≤−2', w('l') & ~el('v')), ('visitante lag oeste ≤−2', w('v') & ~el('l'))):
    mm = m & pi.notna()
    print(f'   {nom:26s} n={int(mm.sum()):5d}  gana local {J.gana_l[mm].mean():.4f}  implícita {pi[mm].mean():.4f}  dif {J.gana_l[mm].mean() - pi[mm].mean():+.4f}'
          f'  carreras−línea {(J.runs - J.linea)[mm].mean():+.3f}')
efecto('   efecto en total/ponches/jonrones', [('sin jet lag', ~el('l') & ~el('v') & ~intl), ('algún equipo con lag este ≥1', (el('l') | el('v'))),
                                            ('algún equipo con lag este ≥2', (el2('l') | el2('v'))), ('local con lag este ≥1', solo_l),
                                            ('visitante con lag este ≥1', solo_v)])
C2 = Comite('MLB jet lag hacia el este (Song, PNAS 2017) → ganador y total')
contra = np.where(solo_l, J.p_ml_v, np.where(solo_v, J.p_ml_l, np.nan))
contra2 = np.where(el2('l') & ~el('v'), J.p_ml_v, np.where(el2('v') & ~el('l'), J.p_ml_l, np.nan))
V2 = [('ganador', 'contra el equipo con lag este ≥1', contra),
      ('ganador', 'contra el equipo con lag este ≥2', contra2),
      ('ganador', 'local con lag este ≥1 → visitante', np.where(solo_l, J.p_ml_v, np.nan)),
      ('ganador', 'local con lag este ≥2 → visitante', np.where(el2('l') & ~el('v'), J.p_ml_v, np.nan)),
      ('ganador', 'visitante con lag este ≥1 → local', np.where(solo_v, J.p_ml_l, np.nan)),
      ('ganador', 'visitante con lag este ≥2 → local', np.where(el2('v') & ~el('l'), J.p_ml_l, np.nan)),
      ('ganador', 'local vuelve al este (salto ≥2 tras viaje) → visitante', np.where((J.salto_l >= 2) & solo_l, J.p_ml_v, np.nan)),
      ('ganador', 'contraste: lag OESTE ≤−2 → en contra', np.where(w('l') & ~el('v') & ~w('v'), J.p_ml_v, np.where(w('v') & ~el('l') & ~w('l'), J.p_ml_l, np.nan))),
      ('total', 'algún equipo con lag este ≥1 → más', np.where(el('l') | el('v'), J.p_mas, np.nan)),
      ('total', 'algún equipo con lag este ≥2 → más', np.where(el2('l') | el2('v'), J.p_mas, np.nan)),
      ('total', 'local con lag este ≥1 → más', np.where(solo_l, J.p_mas, np.nan)),
      ('total', 'ambos con lag este ≥1 → más', np.where(el('l') & el('v'), J.p_mas, np.nan))]
print('   modelo B, reparto del desfase hacia el este · local:', J.lagB_l[~intl].round().value_counts().sort_index().to_dict())
bl = (J.lagB_l >= 2) & ~intl; bv = (J.lagB_v >= 2) & ~intl
V2 += [('ganador B', 'modelo B: contra el equipo con lag este ≥2', np.where(bl & ~bv, J.p_ml_v, np.where(bv & ~bl, J.p_ml_l, np.nan))),
       ('ganador B', 'modelo B: local con lag este ≥2 → visitante', np.where(bl & ~bv, J.p_ml_v, np.nan)),
       ('ganador B', 'modelo B: visitante con lag este ≥2 → local', np.where(bv & ~bl, J.p_ml_l, np.nan)),
       ('total B', 'modelo B: algún equipo con lag este ≥2 → más', np.where(bl | bv, J.p_mas, np.nan))]
for fam, nom, p in V2:
    C2.var(fam, nom, p, J.et.values)
TODOS.append(C2.informe())

# ================================================================== 3) CREPÚSCULO al inicio
def puesta_utc(fecha, lat, lon):
    """puesta de sol (minutos UTC del día civil local aproximado) – fórmula NOAA"""
    N = fecha.dayofyear.values.astype(float)
    g_ = 2 * np.pi / 365 * (N - 1)
    eq = 229.18 * (0.000075 + 0.001868 * np.cos(g_) - 0.032077 * np.sin(g_) - 0.014615 * np.cos(2 * g_) - 0.040849 * np.sin(2 * g_))
    de = (0.006918 - 0.399912 * np.cos(g_) + 0.070257 * np.sin(g_) - 0.006758 * np.cos(2 * g_) + 0.000907 * np.sin(2 * g_)
          - 0.002697 * np.cos(3 * g_) + 0.00148 * np.sin(3 * g_))
    la = np.radians(lat)
    ha = np.degrees(np.arccos(np.clip(np.cos(np.radians(90.833)) / (np.cos(la) * np.cos(de)) - np.tan(la) * np.tan(de), -1, 1)))
    return 720 - 4 * (lon - ha) - eq


fl = pd.to_datetime(J.fecha)
ps = puesta_utc(fl.dt, J.v_lat.values, J.v_lon.values)       # minutos desde 00:00 UTC del día local
t_min = (J.t - fl.dt.tz_localize('UTC')).dt.total_seconds().values / 60
J['min_puesta'] = t_min - ps                                    # inicio − puesta (min); negativo = empieza antes de la puesta
J.loc[~aire | J.v_lat.isna() | (J.tz > -4), 'min_puesta'] = np.nan
print('\n3) CREPÚSCULO · comprobación: mediana de (inicio − puesta) para partidos de noche', round(J.min_puesta[J.dn == 'night'].median(), 1),
      'min; de día', round(J.min_puesta[J.dn == 'day'].median(), 1))
mp = J.min_puesta
efecto('   efecto por franja de inicio respecto a la puesta de sol (aire libre)',
       [('< −180 min', mp < -180), ('−180…−90', mp.between(-180, -90.01)), ('−90…−60', mp.between(-90, -60.01)),
        ('−60…−30', mp.between(-60, -30.01)), ('−30…0', mp.between(-30, -0.01)), ('0…+30', mp.between(0, 30)), ('> +30', mp > 30),
        ('−60…+30 y oficial Clear/Sunny', mp.between(-60, 30) & desp), ('−60…+30 y nublado', mp.between(-60, 30) & nub)])
C3 = Comite('MLB crepúsculo al inicio → total de carreras')
V3 = [('inicio −60…+30 min de la puesta → menos', mp.between(-60, 30)),
      ('inicio −60…+30 y Clear/Sunny → menos', mp.between(-60, 30) & desp),
      ('inicio −90…0 → menos', mp.between(-90, 0)), ('inicio −30…+30 → menos', mp.between(-30, 30)),
      ('inicio −60…+30 y Clear/Sunny/Partly → menos', mp.between(-60, 30) & (desp | (cond == 'Partly Cloudy'))),
      ('inicio −90…−30 → menos', mp.between(-90, -30))]
for nom, m in V3:
    C3.var('total de carreras', nom, np.where(m.fillna(False), J.p_menos, np.nan), J.et.values)
TODOS.append(C3.informe())

N = sum(x[0] for x in TODOS); P = sum(x[1] for x in TODOS); A = sum(x[2] for x in TODOS)
print(f'\nTOTAL MLB: {N} variantes · pasan ENTRENO+ELEGIR {P} (azar ~{N * 0.1587 ** 2:.2f}) · aprueban {A} (azar ~{N * 0.1587 ** 2 * 0.0495:.3f})')
if os.environ.get('GUARDAR'):
    J[['pk', 'fecha', 't', 'loc_n', 'vis_n', 'dn', 'w_cond', 'nube', 'rad', 'nube_fuente', 'lag_l', 'lag_v', 'min_puesta', 'linea', 'runs', 'et', 'p_ml_l', 'p_ml_v', 'p_mas', 'p_menos', 'temp', 'espn_prov', 'fuente']].to_csv(os.environ['GUARDAR'], index=False)
