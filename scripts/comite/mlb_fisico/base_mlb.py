"""Construye la tabla de partidos de MLB con todas las variables físicas previas al partido y las líneas de total.
Uso como módulo: from base_mlb import construir; d = construir(dir_datos, dir_sbr, parquet_2025)
- Tiempo OFICIAL (StatsAPI, a la hora del partido): temperatura, viento «N mph, Out To CF» (ya relativo al campo), condición
  (Dome / Roof Closed / Rain…).
- Tiempo MEDIDO (NASA POWER horario): T, humedad, presión, viento y dirección → densidad del aire.
- Tiempo PREVISTO (Open-Meteo historical-forecast, 2022-2026) a la hora del partido → componente del viento hacia el CF con la
  orientación del campo (azimut de StatsAPI, comprobado contra las etiquetas oficiales).
- Árbitro de home: media de (carreras − línea de cierre) de sus partidos ANTERIORES (encogida).
- Cansancio: lanzamientos del bullpen de cada equipo en los 3 días anteriores (boxscores), partido de ayer con entradas extra,
  día después de noche.
- Líneas: SBRO 2010-2021 (cierre de la casa, con cuota de más y de menos), ESPN 2019-2026 (cierre del proveedor, con cuotas),
  consenso 2025 sin margen (minmaxxxer, solo contraste)."""
import os, re, json, gzip, glob, math
import numpy as np, pandas as pd
from collections import defaultdict

SBR_ID = {'ARI': 109, 'ATL': 144, 'BAL': 110, 'BOS': 111, 'BRS': 111, 'CUB': 112, 'CHC': 112, 'CWS': 145, 'CIN': 113, 'CLE': 114,
          'COL': 115, 'DET': 116, 'HOU': 117, 'KAN': 118, 'LAA': 108, 'LOS': 119, 'LAD': 119, 'MIA': 146, 'MIL': 158, 'MIN': 142,
          'NYM': 121, 'NYY': 147, 'OAK': 133, 'PHI': 143, 'PIT': 134, 'SDG': 135, 'SEA': 136, 'SFO': 137, 'SFG': 137, 'STL': 138,
          'TAM': 139, 'TEX': 140, 'TOR': 141, 'WAS': 120}
# ángulo (grados, sentido horario desde home→CF) hacia el que SOPLA el viento según la etiqueta oficial
ETQ = {'out to cf': 0, 'out to rf': 45, 'out to lf': -45, 'in from cf': 180, 'in from lf': 135, 'in from rf': -135,
       'l to r': 90, 'r to l': -90}


def am2dec(a):
    try:
        a = float(a)
    except Exception:
        return np.nan
    if not np.isfinite(a) or a == 0 or abs(a) < 100:
        return np.nan
    return 1 + (a / 100 if a > 0 else 100 / -a)


def rjsonl(f):
    return [json.loads(l) for l in gzip.open(f, 'rt')] if os.path.exists(f) else []


def parse_viento(s):
    """'12 mph, Out To CF' → (12, ángulo relativo) ; 'Calm' → (0, nan) ; 'None'/'Indoors' → (nan, nan)"""
    if not isinstance(s, str):
        return np.nan, np.nan
    m = re.match(r'\s*(\d+)\s*mph,?\s*(.*)', s)
    if not m:
        return np.nan, np.nan
    v = float(m.group(1)); e = m.group(2).strip().lower().rstrip('.')
    if v == 0 or e in ('calm', 'none'):
        return 0.0, np.nan
    return v, ETQ.get(e, np.nan)


def densidad(tc, rh, ps_kpa):
    """densidad del aire húmedo (kg/m3) con T (°C), HR (%) y presión en superficie (kPa)."""
    es = 0.61078 * np.exp(17.27 * tc / (tc + 237.3))
    pv = rh / 100 * es
    pd_ = ps_kpa - pv
    return (pd_ * 1000 / (287.05 * (tc + 273.15))) + (pv * 1000 / (461.495 * (tc + 273.15)))


def sbr(dir_sbr):
    filas = []
    for f in sorted(glob.glob(os.path.join(dir_sbr, '*.xlsx'))):
        y = int(os.path.basename(f)[:4])
        d = pd.read_excel(f)
        cols = list(d.columns)
        io = [i for i, c in enumerate(cols) if str(c).replace(' ', '').lower() == 'closeou'][0]
        ia = [i for i, c in enumerate(cols) if str(c).replace(' ', '').lower() == 'openou'][0]
        d = d.reset_index(drop=True)
        for i in range(0, len(d) - 1, 2):
            v, h = d.iloc[i], d.iloc[i + 1]
            if str(v.VH) not in ('V', 'N') or str(h.VH) not in ('H', 'N'):
                continue
            md = int(v.Date); mes, dia = md // 100, md % 100
            try:
                fecha = f'{y}-{mes:02d}-{dia:02d}'
                linea = float(v.iloc[io]) if pd.notna(v.iloc[io]) else float(h.iloc[io])
                lin_a = float(v.iloc[ia]) if pd.notna(v.iloc[ia]) else np.nan
            except Exception:
                continue
            filas.append(dict(fecha=fecha, loc_id=SBR_ID.get(str(h.Team)), vis_id=SBR_ID.get(str(v.Team)), sbr_linea=linea,
                              sbr_c_mas=am2dec(v.iloc[io + 1]), sbr_c_menos=am2dec(h.iloc[io + 1]), sbr_apertura=lin_a,
                              sbr_rl=int(h.Final) if str(h.Final).isdigit() else np.nan, sbr_rv=int(v.Final) if str(v.Final).isdigit() else np.nan))
    s = pd.DataFrame(filas)
    s['orden'] = s.groupby(['fecha', 'loc_id']).cumcount()
    return s


PREF = ['Bet365', 'ESPN BET', 'DraftKings', 'Caesars Sportsbook (New Jersey)', 'MGM', 'Unibet', 'Westgate', 'Caesars Sportsbook',
        'DraftKings (old)', 'consensus']


def espn(dir_datos):
    """De cada partido ESPN: total y cuotas finales (overUnder / overOdds / underOdds = cierre) del proveedor preferido
    (Bet365 si está; luego ESPN BET, DraftKings, …). Se descartan proveedores «Live Odds»."""
    filas = []
    for r in rjsonl(os.path.join(dir_datos, 'espn_odds.jsonl.gz')):
        cand = {}
        for it in r.get('odds') or []:
            prov = (it.get('provider') or {}).get('name') or ''
            if 'Live' in prov:
                continue
            ou, o, u = it.get('overUnder'), it.get('overOdds'), it.get('underOdds')
            if ou and o and u and float(ou) > 3:
                ap = None
                op = (it.get('open') or {}).get('total') or {}
                try:
                    ap = float(op.get('american')) if op.get('american') not in (None, '') else None
                except Exception:
                    ap = None
                cand[prov] = dict(espn_prov=prov, espn_linea=float(ou), espn_c_mas=am2dec(o), espn_c_menos=am2dec(u), espn_apertura=ap)
        if not cand:
            continue
        p = next((p for p in PREF if p in cand), sorted(cand)[0])
        filas.append(dict(espn_id=r['id'], fecha_utc=r['fecha'], local=r['local'], visitante=r['visitante'], **cand[p]))
    return pd.DataFrame(filas)


def construir(D, dir_sbr, pq2025=None):
    J = pd.DataFrame(rjsonl(os.path.join(D, 'partidos.jsonl.gz')))
    E = {int(k): v for k, v in json.load(open(os.path.join(D, 'estadios.json'))).items()}
    J = J[(J.codigo == 'F') & J.rl.notna() & J.rv.notna()].copy()
    J = J.drop_duplicates('pk', keep='last')
    J['t'] = pd.to_datetime(J.hora, utc=True)
    J = J.sort_values('t').reset_index(drop=True)
    J['runs'] = J.rl + J.rv
    J['f5'] = [sum(x or 0 for x in a[:5]) + sum(x or 0 for x in b[:5]) if len(a) >= 5 and len(b) >= 5 else np.nan for a, b in zip(J.ent_l, J.ent_v)]
    J['n_ent'] = J.ent_l.map(len)
    for k in ('lat', 'lon', 'elev', 'azimut', 'techo', 'nombre', 'tz'):
        J['v_' + k] = J.venue.map(lambda v: (E.get(int(v)) or {}).get(k) if pd.notna(v) else None)
    # --- tiempo oficial (calendario o boxscore)
    B = pd.DataFrame(rjsonl(os.path.join(D, 'box.jsonl.gz')))
    if len(B):
        B = B.drop_duplicates('pk').set_index('pk')
        J['b_w'] = J.pk.map(B.w); J['b_v'] = J.pk.map(B.v)
        J['ump'] = J.ump.fillna(J.pk.map(B.ump))
    else:
        J['b_w'] = None; J['b_v'] = None
    J['w_viento'] = J.w_viento.where(J.w_viento.notna(), J.b_v)
    tmp = J.b_w.astype(str).str.extract(r'(\d+) degrees,?\s*(.*)')
    J['w_temp'] = pd.to_numeric(J.w_temp, errors='coerce').fillna(pd.to_numeric(tmp[0], errors='coerce'))
    J['w_cond'] = J.w_cond.fillna(tmp[1].str.rstrip('.'))
    pv = J.w_viento.map(parse_viento)
    J['of_vel'] = [x[0] for x in pv]; J['of_ang'] = [x[1] for x in pv]
    cond = J.w_cond.fillna('').str.lower()
    J['cubierto'] = cond.str.contains('dome|roof closed') | J.w_viento.fillna('').str.lower().str.contains('indoor|none')
    J['lluvia_of'] = cond.str.contains('rain|drizzle|shower')
    J['techo_movil'] = J.v_techo.fillna('').str.lower().str.contains('retract')
    J['of_out'] = np.where(J.cubierto, 0.0, J.of_vel * np.cos(np.radians(J.of_ang.fillna(90))))   # + hacia fuera, − hacia dentro
    J.loc[(J.of_vel == 0) & ~J.cubierto, 'of_out'] = 0.0
    # --- NASA POWER (medido) y Open-Meteo (previsto) a la hora del partido
    hora = J.t.dt.floor('h')
    key = J.v_lat.round(3).astype(str) + ',' + J.v_lon.round(3).astype(str) + ',' + J.temp.astype(str)
    PW = json.load(gzip.open(os.path.join(D, 'power.json.gz'), 'rt')) if os.path.exists(os.path.join(D, 'power.json.gz')) else {}
    pcols = {c: np.full(len(J), np.nan) for c in ('T2M', 'RH2M', 'PS', 'WS10M', 'WD10M', 'PRECTOTCORR')}
    idx = {k: {t: i for i, t in enumerate(v['t'])} for k, v in PW.items()}
    hk = hora.dt.strftime('%Y%m%d%H')
    for i, (k, h) in enumerate(zip(key, hk)):
        if k in idx and h in idx[k]:
            for c in pcols:
                try:
                    x = PW[k][c][idx[k][h]]
                    pcols[c][i] = x if x is not None and x > -998 else np.nan
                except Exception:
                    pass
    for c, v in pcols.items():
        J['pw_' + c] = v
    J['densidad'] = densidad(J.pw_T2M, J.pw_RH2M, J.pw_PS)
    FC = json.load(gzip.open(os.path.join(D, 'previsto.json.gz'), 'rt')) if os.path.exists(os.path.join(D, 'previsto.json.gz')) else {}
    fcols = {c: np.full(len(J), np.nan) for c in ('temperature_2m', 'relative_humidity_2m', 'surface_pressure', 'wind_speed_10m',
                                                  'wind_direction_10m', 'wind_gusts_10m', 'precipitation')}
    fidx = {k: {t: i for i, t in enumerate(v['time'])} for k, v in FC.items()}
    hk2 = hora.dt.strftime('%Y-%m-%dT%H:00')
    for i, (k, h) in enumerate(zip(key, hk2)):
        if k in fidx and h in fidx[k]:
            for c in fcols:
                try:
                    x = FC[k][c][fidx[k][h]]
                    fcols[c][i] = np.nan if x is None else x
                except Exception:
                    pass
    for c, v in fcols.items():
        J['fc_' + c] = v
    J['fc_temp_f'] = J.fc_temperature_2m * 9 / 5 + 32
    J['fc_densidad'] = densidad(J.fc_temperature_2m, J.fc_relative_humidity_2m, J.fc_surface_pressure / 10)
    return J, B, E


def orientacion(J):
    """Orientación home→CF de cada estadio deducida de los datos: dirección hacia la que sopla el viento medido (POWER, +180°)
    menos el ángulo de la etiqueta oficial. Media circular ponderada por la velocidad. Se compara con el azimut de StatsAPI."""
    m = J.of_ang.notna() & J.pw_WD10M.notna() & (J.of_vel >= 6) & ~J.cubierto
    out = {}
    for v, g in J[m].groupby('venue'):
        a = np.radians((g.pw_WD10M + 180 - g.of_ang) % 360)
        w = g.of_vel
        c, s = (w * np.cos(a)).sum(), (w * np.sin(a)).sum()
        R = math.hypot(c, s) / w.sum()
        out[v] = dict(n=len(g), orient=(math.degrees(math.atan2(s, c)) % 360), R=R, azimut=g.v_azimut.iloc[0], nombre=g.v_nombre.iloc[0])
    return pd.DataFrame(out).T


def unir_lineas(J, dir_sbr, D, pq2025=None):
    J = J.copy()
    J['fecha_l'] = J.fecha
    J['orden'] = J.sort_values('t').groupby(['fecha', 'loc_id']).cumcount()
    s = sbr(dir_sbr)
    J = J.merge(s.drop(columns=['vis_id']), on=['fecha', 'loc_id', 'orden'], how='left')
    ok = J.sbr_linea.notna() & ((J.sbr_rl != J.rl) | (J.sbr_rv != J.rv))
    J.loc[ok, ['sbr_linea', 'sbr_c_mas', 'sbr_c_menos', 'sbr_apertura']] = np.nan   # marcador distinto: cruce dudoso
    J['sbr_descuadre'] = ok
    e = espn(D)
    if len(e):
        e['t'] = pd.to_datetime(e.fecha_utc, utc=True)
        J['loc_n_l'] = J.loc_n.str.lower(); e['loc_n_l'] = e.local.str.lower()
        J = J.sort_values('t'); e = e.sort_values('t')
        J = pd.merge_asof(J, e.drop(columns=['fecha_utc', 'local', 'visitante']), on='t', by='loc_n_l', tolerance=pd.Timedelta('3h'),
                          direction='nearest')
    else:
        for c in ('espn_linea', 'espn_c_mas', 'espn_c_menos', 'espn_apertura', 'espn_prov'):
            J[c] = np.nan
    if pq2025 and os.path.exists(pq2025):
        m = pd.read_parquet(pq2025)[['date_et', 'home_team', 'away_team', 'home_score', 'away_score', 'close_total', 'close_over_prob', 'open_total', 'start_time_utc']]
        m['t'] = pd.to_datetime(m.start_time_utc, utc=True); m['loc_n_l'] = m.home_team.str.lower()
        m = m.rename(columns={'close_total': 'mm_linea', 'close_over_prob': 'mm_p_mas', 'open_total': 'mm_apertura'}).sort_values('t')
        J = pd.merge_asof(J.sort_values('t'), m[['t', 'loc_n_l', 'mm_linea', 'mm_p_mas', 'mm_apertura']], on='t', by='loc_n_l',
                          tolerance=pd.Timedelta('3h'), direction='nearest')
    J = J.sort_values('t').reset_index(drop=True)
    # línea de apuesta: SBRO (2010-2021) y si no ESPN; cuotas reales de esa casa
    J['linea'] = J.sbr_linea.fillna(J.espn_linea)
    J['c_mas'] = np.where(J.sbr_linea.notna(), J.sbr_c_mas, J.espn_c_mas)
    J['c_menos'] = np.where(J.sbr_linea.notna(), J.sbr_c_menos, J.espn_c_menos)
    J['fuente'] = np.where(J.sbr_linea.notna(), 'sbro', np.where(J.espn_linea.notna(), 'espn', ''))
    return J


def contexto(J, B):
    """Árbitro (previo), bullpen 3 días, entradas extra ayer, día después de noche. Todo con partidos ANTERIORES."""
    J = J.sort_values('t').reset_index(drop=True).copy()
    J['res_linea'] = J.runs - J.linea
    J['res_media'] = J.runs - J.groupby('temp').runs.transform(lambda x: x.shift().expanding().mean()).fillna(J.runs.mean())
    # árbitro: media previa de (carreras − línea) encogida hacia 0 con k = 40 partidos
    st = defaultdict(lambda: [0.0, 0, 0.0, 0])
    a_lin, a_n, a_med = [], [], []
    for u, rl_, rm in zip(J.ump, J.res_linea, J.res_media):
        s = st[u] if pd.notna(u) else [0.0, 0, 0.0, 0]
        a_lin.append(s[0] / (s[1] + 40)); a_n.append(s[1]); a_med.append(s[2] / (s[3] + 40))
        if pd.notna(u):
            if np.isfinite(rl_):
                s[0] += rl_; s[1] += 1
            if np.isfinite(rm):
                s[2] += rm; s[3] += 1
    J['ump_lin'] = a_lin; J['ump_n'] = a_n; J['ump_med'] = a_med
    # bullpen y descanso por equipo
    bp = {}
    if len(B):
        for pk, r in B.iterrows():
            for k in ('l', 'v'):
                lst = r.get('p' + k) or []
                bp[(pk, k)] = sum((x[1] or 0) for x in lst[1:]) if isinstance(lst, list) else np.nan
    hist = defaultdict(list)   # equipo -> [(t, fecha, bullpen_pitches, n_ent, dn)]
    cols = defaultdict(list)
    for r in J.itertuples():
        f = pd.Timestamp(r.fecha)
        for lado, eq in (('l', r.loc_id), ('v', r.vis_id)):
            H = hist[eq]
            p3 = sum(x[2] for x in H if 0 < (f - x[1]).days <= 3 and np.isfinite(x[2])) if H else 0
            p1 = sum(x[2] for x in H if (f - x[1]).days == 1 and np.isfinite(x[2])) if H else 0
            ayer = [x for x in H if (f - x[1]).days == 1]
            cols[lado + '_bp3'].append(p3); cols[lado + '_bp1'].append(p1)
            cols[lado + '_extra_ayer'].append(int(any(x[3] > 9 for x in ayer)))
            cols[lado + '_noche_ayer'].append(int(any(x[4] == 'night' for x in ayer)))
            cols[lado + '_jugo_ayer'].append(int(bool(ayer)))
        for lado, eq in (('l', r.loc_id), ('v', r.vis_id)):
            hist[eq].append((r.t, pd.Timestamp(r.fecha), bp.get((r.pk, lado), np.nan), r.n_ent, r.dn))
            hist[eq] = hist[eq][-6:]
    for c, v in cols.items():
        J[c] = v
    J['bp3'] = J.l_bp3 + J.v_bp3
    J['dia_tras_noche'] = ((J.dn == 'day') & ((J.l_noche_ayer == 1) | (J.v_noche_ayer == 1))).astype(int)
    J['dia_tras_noche_ambos'] = ((J.dn == 'day') & (J.l_noche_ayer == 1) & (J.v_noche_ayer == 1)).astype(int)
    J['extra_ayer'] = ((J.l_extra_ayer == 1) | (J.v_extra_ayer == 1)).astype(int)
    return J
