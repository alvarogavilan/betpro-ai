"""Tabla base NBA (una fila por partido) para el comité estructural:
ESPN (oficiales, sede, marcador, prórroga, tiros libres y faltas) + cuotas de apertura/cierre
(SBR 2007-08 → ene-2023; ESPN core 2017+ como relleno; minmaxxxer 2024-27) + calendario de cada equipo
(descanso, 3 en 4, 4 en 6, 5 en 7, gira, km, husos, altitud, prórroga previa, hora local y «hora del cuerpo»).
Uso: python3 -I base_nba.py <dir_espn> <sbr_nba.parquet> <dir_minmaxxxer> <salida.parquet>"""
import glob, gzip, json, math, os, sys
from datetime import timedelta
from zoneinfo import ZoneInfo
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sedes_nba import C as CIU

ET = ZoneInfo('America/New_York')


def num(x):
    try: return float(x)
    except Exception: return np.nan


def par(s):
    try: a, b = str(s).split('-'); return float(a), float(b)
    except Exception: return np.nan, np.nan


def core_lineas(core):
    """Casa preferida con total: (total cierre, hándicap local cierre, cuota más, cuota menos, total apertura, hándicap apertura).
    Se descartan las cuotas en directo («Live») y los modelos de predicción (accuscore, numberfire, teamrankings)."""
    PRI = ['ESPN BET', 'DraftKings', 'Draft Kings', 'Caesars Sportsbook', 'Caesars', "Caesar's", 'MGM', 'Westgate', 'consensus',
           'Unibet', 'BetfairSportsbook', 'SugarHouse', 'PointsBet', 'Wynn', 'CG Technology']
    its = [it for it in core or [] if 'live' not in str((it.get('provider') or {}).get('name')).lower()]
    its = [it for it in its if (it.get('provider') or {}).get('name') in PRI or str((it.get('provider') or {}).get('name')).startswith('Caesars Sportsbook')]
    its.sort(key=lambda it: PRI.index(it['provider']['name']) if it['provider']['name'] in PRI else 4)
    for it in its:
        ou = num(it.get('overUnder'))
        if np.isnan(ou): continue
        cl = it.get('close') or {}; op = it.get('open') or {}
        tc = num(((cl.get('total') or {}).get('value'))) if cl.get('total') else ou
        if np.isnan(tc): tc = ou
        h = it.get('homeTeamOdds') or {}
        sc = num(((h.get('close') or {}).get('pointSpread') or {}).get('value')) if h.get('close') else np.nan
        if np.isnan(sc): sc = num(it.get('spread'))
        so = num(((h.get('open') or {}).get('pointSpread') or {}).get('value')) if h.get('open') else np.nan
        to = num(((op.get('total') or {}).get('value'))) if op.get('total') else np.nan
        qo = num(((cl.get('over') or {}).get('american'))) if cl.get('over') else num(it.get('overOdds'))
        qu = num(((cl.get('under') or {}).get('american'))) if cl.get('under') else num(it.get('underOdds'))
        return tc, sc, qo, qu, to, so
    return (np.nan,) * 6


def cargar_espn():
    R = []
    for f in sorted(glob.glob(os.path.join(DESP, 'nbaest__espn_nba_*.jsonl.gz'))):
        for ln in gzip.open(f, 'rt'):
            r = json.loads(ln)
            if r.get('tipo') not in (2, 3, 5): continue
            h, a = r['eq'].get('home'), r['eq'].get('away')
            if not h or not a: continue
            ph, pa = num(h['pts']), num(a['pts'])
            if np.isnan(ph) or np.isnan(pa) or ph + pa < 120: continue
            bh, ba = (r.get('box') or {}).get('home') or {}, (r.get('box') or {}).get('away') or {}
            ftm_h, fta_h = par(bh.get('freeThrowsMade-freeThrowsAttempted')); ftm_a, fta_a = par(ba.get('freeThrowsMade-freeThrowsAttempted'))
            tc, sc, qo, qu, to, so = core_lineas(r.get('core'))
            R.append(dict(id=r['id'], t=pd.Timestamp(r['fecha']), tipo=r['tipo'], neutral=bool(r.get('neutral')),
                          ciudad=(r.get('sede') or {}).get('ciudad'), hid=h['id'], aid=a['id'], habr=h['abr'], aabr=a['abr'],
                          ph=ph, pa=pa, nper=len(h.get('lin') or []),
                          ofic=[o['n'] for o in r.get('ofic') or [] if o.get('n')],
                          fta=fta_h + fta_a, ftm=ftm_h + ftm_a, fta_h=fta_h, fta_a=fta_a,
                          fouls=num(bh.get('fouls')) + num(ba.get('fouls')),
                          c_to=tc, c_sp=sc, c_qo=qo, c_qu=qu, c_too=to, c_spo=so))
    D = pd.DataFrame(R).drop_duplicates('id')
    D['t'] = pd.to_datetime(D.t, utc=True)
    D['fecha'] = D.t.dt.tz_convert(ET).dt.tz_localize(None).dt.normalize()
    D['temp'] = np.where(D.fecha.dt.month >= 8, D.fecha.dt.year, D.fecha.dt.year - 1)
    D.loc[(D.fecha.dt.year == 2020) & (D.fecha.dt.month.between(8, 10)), 'temp'] = 2019    # burbuja
    D.loc[(D.fecha.dt.year == 2020) & (D.fecha.dt.month == 12), 'temp'] = 2020
    return D.sort_values('t').reset_index(drop=True)


def unir_cuotas(D):
    D = D.copy()
    for c in ('sp_o', 'sp_c', 'to_o', 'to_c', 'q_o', 'q_u'): D[c] = np.nan
    D['fuente'] = ''
    S = pd.read_parquet(SBR)
    S = S[~S.neutral | True]
    S['k'] = S.fecha.dt.strftime('%Y-%m-%d') + '_' + S.pl.astype(int).astype(str) + '_' + S.pv.astype(int).astype(str)
    S = S.drop_duplicates('k', keep=False).set_index('k')
    k = D.fecha.dt.strftime('%Y-%m-%d') + '_' + D.ph.astype(int).astype(str) + '_' + D.pa.astype(int).astype(str)
    m = k.isin(S.index)
    for c in ('sp_o', 'sp_c', 'to_o', 'to_c'): D.loc[m, c] = S.loc[k[m], c].values
    D.loc[m, 'fuente'] = 'sbr'
    M = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(os.path.join(DMM, 'minmaxxxer_nba_*.parquet')))], ignore_index=True)
    M['k'] = M.date_et.astype(str).str[:10] + '_' + M.home_score.astype(int).astype(str) + '_' + M.away_score.astype(int).astype(str)
    M = M.drop_duplicates('k', keep=False).set_index('k')
    m2 = k.isin(M.index) & (D.fuente == '')
    D.loc[m2, 'sp_o'] = M.loc[k[m2], 'open_spread_home'].values; D.loc[m2, 'sp_c'] = M.loc[k[m2], 'close_spread_home'].values
    D.loc[m2, 'to_o'] = M.loc[k[m2], 'open_total'].values; D.loc[m2, 'to_c'] = M.loc[k[m2], 'close_total'].values
    D.loc[m2, 'fuente'] = 'minmax'
    m3 = (D.fuente == '') & D.c_to.notna()
    D.loc[m3, 'to_c'] = D.c_to[m3]; D.loc[m3, 'sp_c'] = D.c_sp[m3]; D.loc[m3, 'to_o'] = D.c_too[m3]; D.loc[m3, 'sp_o'] = D.c_spo[m3]
    D.loc[m3, 'q_o'] = D.c_qo[m3]; D.loc[m3, 'q_u'] = D.c_qu[m3]; D.loc[m3, 'fuente'] = 'espn'
    # control de cordura
    bad = (D.to_c < 150) | (D.to_c > 280) | (D.sp_c.abs() > 25)
    D.loc[bad, ['to_c', 'sp_c']] = np.nan
    bad = (D.to_o < 150) | (D.to_o > 280) | (D.sp_o.abs() > 25)
    D.loc[bad, ['to_o', 'sp_o']] = np.nan
    return D


def km(a, b):
    p = math.pi / 180
    h = math.sin((b[0] - a[0]) * p / 2) ** 2 + math.cos(a[0] * p) * math.cos(b[0] * p) * math.sin((b[1] - a[1]) * p / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def calendario(D):
    # ciudad de cada partido: la de la sede si está en la tabla; si no, la ciudad modal del local en esa temporada
    D['ciu'] = D.ciudad.where(D.ciudad.isin(CIU.keys()))
    modal = D.dropna(subset=['ciu']).groupby(['hid', 'temp']).ciu.agg(lambda s: s.value_counts().index[0])
    modal_all = D.dropna(subset=['ciu']).groupby('hid').ciu.agg(lambda s: s.value_counts().index[0])
    falta = D.ciu.isna()
    D.loc[falta, 'ciu'] = [modal.get((h, t), modal_all.get(h)) for h, t in zip(D.hid[falta], D.temp[falta])]
    casa = D[~D.neutral].groupby(['hid', 'temp']).ciu.agg(lambda s: s.value_counts().index[0])
    L = []
    for lado, eq, riv in (('h', 'hid', 'aid'), ('a', 'aid', 'hid')):
        x = D[['id', 't', 'fecha', 'temp', 'ciu', 'nper', eq, riv, 'neutral']].rename(columns={eq: 'eqp', riv: 'riv'})
        x['lado'] = lado; L.append(x)
    L = pd.concat(L).sort_values(['eqp', 't']).reset_index(drop=True)
    L['casa_ciu'] = [casa.get((e, t)) for e, t in zip(L.eqp, L.temp)]
    L['en_casa'] = (L.lado == 'h') & ~L.neutral
    g = L.groupby(['eqp', 'temp'])
    L['prev_fecha'] = g.fecha.shift(1); L['prev_ciu'] = g.ciu.shift(1); L['prev_ot'] = g.nper.shift(1) > 4
    L['prev_t'] = g.t.shift(1); L['prev_casa'] = g.en_casa.shift(1)
    L['descanso'] = (L.fecha - L.prev_fecha).dt.days - 1          # 0 = segundo de back-to-back
    for n, w in (('en4', 3), ('en6', 5), ('en7', 6)):
        L[n] = [((L.fecha.iloc[max(0, i - 7):i + 1] >= L.fecha.iloc[i] - timedelta(days=w)) & (L.eqp.iloc[max(0, i - 7):i + 1] == L.eqp.iloc[i])).sum()
                for i in range(len(L))]
    # gira: partidos seguidos fuera de casa (incluido este); para el local, longitud de la gira de la que vuelve
    gira, prev_gira = [], []
    cur, ult, last_eq = 0, 0, None
    for e, ca in zip(L.eqp, L.en_casa):
        if e != last_eq: cur, ult, last_eq = 0, 0, e
        if ca:
            prev_gira.append(cur); gira.append(0)
            if cur: ult = cur
            cur = 0
        else:
            cur += 1; gira.append(cur); prev_gira.append(0)
    L['gira'] = gira; L['vuelve_de'] = prev_gira
    hs, cur, last_eq = [], 0, None
    for e, ca in zip(L.eqp, L.en_casa):
        if e != last_eq: cur, last_eq = 0, e
        cur = cur + 1 if ca else 0; hs.append(cur)
    L['serie_casa'] = hs
    def geo(c, i): return CIU[c][i] if c in CIU else np.nan
    L['lat'] = [geo(c, 0) for c in L.ciu]; L['lon'] = [geo(c, 1) for c in L.ciu]; L['alt'] = [geo(c, 3) for c in L.ciu]
    L['plat'] = [geo(c, 0) for c in L.prev_ciu]; L['plon'] = [geo(c, 1) for c in L.prev_ciu]; L['palt'] = [geo(c, 3) for c in L.prev_ciu]
    L['km'] = [km((a, b), (c, d)) if not np.isnan(a + b + c + d) else np.nan for a, b, c, d in zip(L.plat, L.plon, L.lat, L.lon)]
    def off(c, t):
        if c not in CIU or pd.isna(t): return np.nan
        return t.tz_convert(ZoneInfo(CIU[c][2])).utcoffset().total_seconds() / 3600
    L['tz'] = [off(c, t) for c, t in zip(L.ciu, L.t)]
    L['ptz'] = [off(c, t) for c, t in zip(L.prev_ciu, L.t)]
    L['tzcasa'] = [off(c, t) for c, t in zip(L.casa_ciu, L.t)]
    L['dtz'] = L.tz - L.ptz                      # >0: viaja hacia el este
    L['h_local'] = [t.tz_convert(ZoneInfo(CIU[c][2])).hour + t.tz_convert(ZoneInfo(CIU[c][2])).minute / 60 if c in CIU else np.nan for c, t in zip(L.ciu, L.t)]
    L['h_cuerpo'] = L.h_local - (L.tz - L.tzcasa)  # hora del partido en el reloj de su ciudad
    L['alt_prev_seguida'] = (L.palt >= 1200) & (L.alt >= 1200) & (L.descanso <= 1)
    cols = ['descanso', 'en4', 'en6', 'en7', 'gira', 'vuelve_de', 'serie_casa', 'km', 'dtz', 'tz', 'tzcasa', 'h_local', 'h_cuerpo',
            'prev_ot', 'alt', 'palt', 'alt_prev_seguida']
    for lado in ('h', 'a'):
        x = L[L.lado == lado].set_index('id')[cols].add_prefix(lado + '_')
        D = D.join(x, on='id')
    return D


if __name__ == '__main__':
  DESP, SBR, DMM, OUT = sys.argv[1:5]
  D = cargar_espn(); print('ESPN', len(D), D.groupby('temp').size().to_dict())
  D = unir_cuotas(D)
  print('con cierre total', D.to_c.notna().sum(), D.groupby(['temp', 'fuente']).size().unstack(fill_value=0).to_string())
  D = calendario(D)
  D['ofic_s'] = D.ofic.apply(lambda x: '|'.join(x))
  D.drop(columns=['ofic']).to_parquet(OUT)
  print('guardado', OUT, D.shape)
