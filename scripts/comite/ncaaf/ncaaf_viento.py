"""¿Funciona el «viento NFL» en el fútbol americano universitario? (8/12/2026)
Datos: resultados y estadio de la biblioteca (ESPN), líneas de total de sportsdataverse/cfbfastR-data (mediana de casas),
viento a la hora del saque: MEDIDO (NASA POWER, horario) para 2015-2021 y PREVISTO (Open-Meteo historical-forecast) para 2022-2025.
Etapas: ENTRENO 2015-2018 y ELEGIR 2019-2021 (viento medido) → CIEGO 2022-2025 (viento previsto, como se apostaría).
Además, la regla de la NFL tal cual (previsto ≥10 mph → menos) se mide en el ciego sin tocar nada.
Uso: python3 -I ncaaf_viento.py <dir hist_espn_ncaaf> <cfb_line_odds.csv.gz> <salida dir>"""
import sys, os, glob, gzip, json, math, time, urllib.request, urllib.parse
import numpy as np, pandas as pd
H, L, OUT = sys.argv[1:4]; os.makedirs(OUT, exist_ok=True)
T0 = time.time(); PRESUPUESTO = float(os.environ.get('PRESUPUESTO_MIN', 1e9)) * 60   # al pasarlo se guarda lo hecho y se sigue en otra vuelta
def get(u, n=4):
    for i in range(n):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'user-agent': 'research-client/1.0'}), timeout=90))
        except Exception as e: err = e; time.sleep(3 * (i + 1))
    print('fallo', u[:110], err, flush=True); return None
# ---------------- partidos
P = []
for f in sorted(glob.glob(os.path.join(H, '*.jsonl.gz'))):
    for l in gzip.open(f, 'rt'):
        x = json.loads(l)
        if x.get('terminado') and x.get('gl') is not None: P.append(x)
P = pd.DataFrame(P); P['gid'] = P.id.str.split(':').str[1].astype(int); P['t'] = pd.to_datetime(P.fecha, utc=True)
P['temp'] = np.where(P.t.dt.month <= 6, P.t.dt.year - 1, P.t.dt.year)
print('partidos ESPN', len(P), P.temp.min(), P.temp.max())
# ---------------- líneas: mediana de las casas
Ld = pd.read_csv(L); Ld = Ld[(Ld.market_type == 'total') & (Ld.abbr == 'over') & Ld.lines.notna()]
lin = Ld.groupby('game_id').lines.median().rename('linea'); P = P.join(lin, on='gid'); P = P[P.linea.notna()]
print('con línea de total', len(P))
# ---------------- estadios: ciudad, estado e interior desde ESPN
VF = os.path.join(OUT, 'estadios.json'); V = json.load(open(VF)) if os.path.exists(VF) else {}
for sede, g in P.groupby('sede'):
    if sede in V: continue
    gid = int(g.gid.iloc[-1]); s = get(f'https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event={gid}')
    v = ((s or {}).get('gameInfo') or {}).get('venue') or {}; a = v.get('address') or {}
    V[sede] = {'ciudad': a.get('city'), 'estado': a.get('state'), 'pais': a.get('country'), 'id': v.get('id'), 'interior': None}
    if v.get('id'):
        c = get(f'https://sports.core.api.espn.com/v2/sports/football/leagues/college-football/venues/{v["id"]}')
        if c: V[sede]['interior'] = c.get('indoor')
    time.sleep(0.2)
json.dump(V, open(VF, 'w'))
EST = {'AL':'Alabama','AK':'Alaska','AZ':'Arizona','AR':'Arkansas','CA':'California','CO':'Colorado','CT':'Connecticut','DE':'Delaware','FL':'Florida','GA':'Georgia','HI':'Hawaii','ID':'Idaho','IL':'Illinois','IN':'Indiana','IA':'Iowa','KS':'Kansas','KY':'Kentucky','LA':'Louisiana','ME':'Maine','MD':'Maryland','MA':'Massachusetts','MI':'Michigan','MN':'Minnesota','MS':'Mississippi','MO':'Missouri','MT':'Montana','NE':'Nebraska','NV':'Nevada','NH':'New Hampshire','NJ':'New Jersey','NM':'New Mexico','NY':'New York','NC':'North Carolina','ND':'North Dakota','OH':'Ohio','OK':'Oklahoma','OR':'Oregon','PA':'Pennsylvania','RI':'Rhode Island','SC':'South Carolina','SD':'South Dakota','TN':'Tennessee','TX':'Texas','UT':'Utah','VT':'Vermont','VA':'Virginia','WA':'Washington','WV':'West Virginia','WI':'Wisconsin','WY':'Wyoming','DC':'District of Columbia'}
for sede, v in V.items():
    if 'lat' in v or not v.get('ciudad'): continue
    r = (get('https://geocoding-api.open-meteo.com/v1/search?count=10&name=' + urllib.parse.quote(v['ciudad'])) or {}).get('results') or []
    est = EST.get(v.get('estado') or '', v.get('estado'))
    r2 = [x for x in r if x.get('admin1') == est] or ([x for x in r if x.get('country_code') == 'US'] if est else []) or r[:1]
    if r2: v['lat'], v['lon'] = r2[0]['latitude'], r2[0]['longitude']
json.dump(V, open(VF, 'w'))
P['lat'] = P.sede.map(lambda s: V.get(s, {}).get('lat')); P['lon'] = P.sede.map(lambda s: V.get(s, {}).get('lon'))
P['interior'] = P.sede.map(lambda s: V.get(s, {}).get('interior'))
print('estadios', len(V), '· con coordenadas', sum('lat' in v for v in V.values()), '· cubiertos', sum(bool(v.get('interior')) for v in V.values()))
P = P[P.lat.notna() & (P.interior != True)]
print('al aire libre y localizados', len(P))
# ---------------- viento a la hora del saque
WF = os.path.join(OUT, 'viento.json'); W = json.load(open(WF)) if os.path.exists(WF) else {}
med = {}
for (la, lo, te), g in P[P.temp <= 2021].groupby([P.lat.round(2), P.lon.round(2), 'temp']):
    k = f'{la},{lo},{te}'
    if all(str(x) in W for x in g.gid): continue
    if k not in med:
        d = get(f'https://power.larc.nasa.gov/api/temporal/hourly/point?parameters=WS10M,T2M,PRECTOTCORR&community=RE&latitude={la}&longitude={lo}'
                f'&start={te}0801&end={te + 1}0131&format=JSON&time-standard=UTC')
        med[k] = (d or {}).get('properties', {}).get('parameter', {})
    pa = med[k]
    for r in g.itertuples():
        h = r.t.floor('h').strftime('%Y%m%d%H')
        try: W[str(r.gid)] = {'v': pa['WS10M'][h] * 2.237, 'tc': pa['T2M'][h], 'll': pa['PRECTOTCORR'][h], 'f': 'medido'}
        except Exception: pass
print('viento medido', sum(1 for v in W.values() if v['f'] == 'medido'), flush=True)
# previsión: UNA petición por estadio y temporada (agosto-enero), no una por partido (eso tardaba > 5 h)
fc, n = {}, 0
for (lat, lon, te), g in P[P.temp >= 2022].groupby(['lat', 'lon', 'temp']):
    if all(str(x) in W for x in g.gid): continue
    if time.time() - T0 > PRESUPUESTO:
        json.dump(W, open(WF, 'w')); open(os.path.join(OUT, 'INCOMPLETO'), 'w').write('1')
        print('INCOMPLETO: presupuesto de tiempo agotado; viento guardado', len(W), '· se sigue en otra vuelta', flush=True); sys.exit(0)
    d = get(f'https://historical-forecast-api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&start_date={te}-08-01&end_date={min(f"{te + 1}-01-31", time.strftime("%Y-%m-%d"))}'
            '&hourly=wind_speed_10m,wind_gusts_10m,temperature_2m,precipitation&wind_speed_unit=mph&timezone=UTC')
    if d and 'hourly' in d:
        ix = {t: i for i, t in enumerate(d['hourly']['time'])}
        for r in g.itertuples():
            i = ix.get(r.t.floor('h').strftime('%Y-%m-%dT%H:00'))
            if i is None or d['hourly']['wind_speed_10m'][i] is None: continue
            W[str(r.gid)] = {'v': d['hourly']['wind_speed_10m'][i], 'r': d['hourly']['wind_gusts_10m'][i], 'tc': d['hourly']['temperature_2m'][i], 'll': d['hourly']['precipitation'][i], 'f': 'previsto'}
    n += 1; time.sleep(1.0)
    if n % 100 == 0: print('previsto: estadios-temporada', n, '· partidos', sum(1 for v in W.values() if v['f'] == 'previsto'), flush=True); json.dump(W, open(WF, 'w'))
json.dump(W, open(WF, 'w'))
print('viento previsto', sum(1 for v in W.values() if v['f'] == 'previsto'), flush=True)
json.dump(W, open(WF, 'w'))
P['viento'] = P.gid.map(lambda g: (W.get(str(g)) or {}).get('v')); P['tc'] = P.gid.map(lambda g: (W.get(str(g)) or {}).get('tc'))
P['ll'] = P.gid.map(lambda g: (W.get(str(g)) or {}).get('ll'))
P = P[P.viento.notna()].copy(); P.to_csv(os.path.join(OUT, 'ncaaf_viento.csv'), index=False)
# ---------------- comité
tot = P.gl + P.gv
P['p_menos'] = np.where(tot < P.linea, 0.909, np.where(tot > P.linea, -1.0, 0.0)); P['p_mas'] = np.where(tot > P.linea, 0.909, np.where(tot < P.linea, -1.0, 0.0))
T = [P.temp.between(2015, 2018).values, P.temp.between(2019, 2021).values, (P.temp >= 2022).values]
print(f'\nNCAAF con viento: entreno {T[0].sum()} · elegir {T[1].sum()} · ciego {T[2].sum()} (a -110 = 1,91)')
print('base ciego: menos', f'{100 * P.p_menos[T[2]].mean():+.1f}%', 'más', f'{100 * P.p_mas[T[2]].mean():+.1f}%')
def zr(x):
    n = len(x)
    if n < 30: return n, float('nan'), 0.0
    return n, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(n)
APR = []
def fam(nom, vs, col):
    fil = [(et, *[zr(P[col].values[m.fillna(False).values & t]) for t in T]) for et, m in vs]
    for et, tr, el, ci in fil: print(f'   {nom:34s} {et:16s} entreno {tr[1]:+6.1f}% n{tr[0]:5d} | elegir {el[1]:+6.1f}% n{el[0]:5d} z{el[2]:+.2f} | CIEGO {ci[1]:+6.1f}% n{ci[0]:5d} z{ci[2]:+.2f}')
    ok = [f for f in fil if f[1][2] > 1 and f[2][2] > 1]
    if ok:
        et, tr, el, ci = max(ok, key=lambda f: f[2][2]); a = ci[1] > 0 and ci[2] > 1.65
        print(('✅ APRUEBA ' if a else '✗ elegida, falla a ciegas ') + f'{nom} «{et}»: CIEGO {ci[1]:+.1f}% (n {ci[0]}, z {ci[2]:+.2f})')
        if a: APR.append((nom, et, round(ci[1], 1), ci[0]))
    else: print(f'   ✗ {nom}: no pasa entreno+elegir')
w = P.viento
fam('viento → menos', [(f'≥{u} mph', w >= u) for u in (8, 10, 12, 15, 18)], 'p_menos')
fam('viento → más (contraste)', [(f'≥{u} mph', w >= u) for u in (8, 10, 12, 15)], 'p_mas')
fam('viento → menos, línea alta', [(f'≥{u} mph y línea ≥55', (w >= u) & (P.linea >= 55)) for u in (10, 12, 15)], 'p_menos')
fam('lluvia → menos', [(f'≥{u} mm/h', P.ll >= u) for u in (0.5, 1, 2.5)], 'p_menos')
fam('frío → menos', [(f'≤{u} °C', P.tc <= u) for u in (5, 0, -5)], 'p_menos')
fam('calor → menos', [(f'≥{u} °C', P.tc >= u) for u in (30, 33)], 'p_menos')
c = P[T[2]]
for u in (10, 12, 15):
    n_, r_, z_ = zr(c.p_menos[c.viento >= u].values); print(f'REGLA NFL TAL CUAL en el ciego: previsto ≥{u} mph → menos: {r_:+.1f}% (n {n_}, z {z_:+.2f}) · por temporada ' +
        ' '.join(f'{y}:{100 * c.p_menos[(c.viento >= u) & (c.temp == y)].mean():+.0f}%' for y in sorted(c.temp.unique())))
print('APRUEBAN:', APR or 'ninguna')
