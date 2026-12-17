"""Paso 4: cruce con nuestras pistas y búsqueda de patrones con el dinero REAL de todas las carteras.

A) Celdas (deporte × tipo de mercado × lado × fase × tramo de precio): ROI de las posiciones de TOMADOR puro (sin nada como
   creador: lo que obtendría un apostante que cruza el libro), con comisión y liquidación. Protocolo: pasa si ROI > 0 y
   z > 1 en ENTRENO y en ELEGIR (n ≥ 200 en cada uno); después se mira el CIEGO. Se cuentan las celdas probadas y las
   esperadas por azar.
B) Nuestras pistas con Polymarket:
   - NFL viento ≥ 10 mph (previsión archivada de Open-Meteo a la hora del saque, 21 estadios al aire libre) → menos.
   - Directo «menos goles» en fútbol (compras de Under después del inicio).
   - Empate en directo (compras de «Sí» en mercados de empate después del inicio).
   - Qué hacen ahí los persistentes.
Uso: python3 cruce.py <catalogo.jsonl.gz> <dir_pos> <dir_res>
"""
import sys, os, json, gzip, glob, math, re, csv, io, time, collections, urllib.request
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

CAT, DPOS, DRES = sys.argv[1:4]
sel = json.load(open(os.path.join(DRES, 'seleccion.json')))
C1, C2, PERS = sel['C1'], sel['C2'], set(sel['PERS'])
per = lambda t: 0 if t < C1 else (1 if t < C2 else 2)
NOM = ['ENTRENO', 'ELEGIR', 'CIEGO']
MKT, EVS = {}, {}
for l in gzip.open(CAT, 'rt'):
    e = json.loads(l)
    EVS[e['ev']] = e
    for m in e['m']:
        if m['v'] <= 0: continue
        MKT[m['id']] = dict(ev=e['ev'], t=e['ini'] or e['fin'], res=m['res'], dep=e['dep'] if e['partido'] else 'futuros', mt=m['mt'] or '-',
                            gi=m['gi'] or (e['ini'] if e['partido'] else None), lados=m['lados'], q=m['q'] or '', slug=e['slug'] or '', l=m['l'])


def lado_txt(mk, o, p):
    la = str(mk['lados'][o]).lower()
    if la in ('over', 'under'): return la
    if 'draw' in mk['q'].lower(): return 'empate:' + la
    if la in ('yes', 'no'): return la
    return 'fav' if p >= 0.5 else 'no_fav'


def posiciones():
    for f in sorted(glob.glob(os.path.join(DPOS, 'pos_*.tsv.gz'))):
        for l in gzip.open(f, 'rt'):
            c = l.rstrip('\n').split('\t')
            mk = MKT.get(int(c[1]))
            if not mk: continue
            cash, fees, stake, h0, h1 = map(float, c[2:7])
            if stake <= 0.5: continue
            yield c, mk, cash - fees + h0 * mk['res'][0] + h1 * mk['res'][1], stake


# ---------------------------------------------------------------- viento NFL (Open-Meteo, previsión archivada)
EST = {'BUF': (42.774, -78.787), 'MIA': (25.958, -80.239), 'NE': (42.091, -71.264), 'NYJ': (40.814, -74.074), 'NYG': (40.814, -74.074),
       'BAL': (39.278, -76.623), 'CIN': (39.095, -84.516), 'CLE': (41.506, -81.700), 'PIT': (40.447, -80.016), 'JAX': (30.324, -81.637),
       'TEN': (36.166, -86.771), 'DEN': (39.744, -105.020), 'KC': (39.049, -94.484), 'PHI': (39.901, -75.168), 'WAS': (38.908, -76.864),
       'CHI': (41.862, -87.617), 'GB': (44.501, -88.062), 'CAR': (35.226, -80.853), 'TB': (27.976, -82.503), 'SF': (37.403, -121.970), 'SEA': (47.595, -122.332)}
viento = {}   # id evento -> mph
try:
    raw = urllib.request.urlopen('https://github.com/nflverse/nfldata/raw/master/data/games.csv', timeout=60).read().decode()
    games = [r for r in csv.DictReader(io.StringIO(raw)) if int(r['season']) >= 2024]
    ali = {'LA': ['la', 'lar'], 'WAS': ['was', 'wsh'], 'JAX': ['jax', 'jac'], 'LV': ['lv', 'lvr']}
    nfl_ev = {}
    for e in EVS.values():
        m = re.match(r'nfl-([a-z]+)-([a-z]+)-(\d{4}-\d{2}-\d{2})', e['slug'] or '')
        if m: nfl_ev.setdefault(m.group(3), []).append((m.group(1), m.group(2), e['ev']))
    NY = ZoneInfo('America/New_York'); cache = {}
    for r in games:
        h, a = r['home_team'], r['away_team']
        if h not in EST or r['roof'] not in ('outdoors', 'open') or r['location'] == 'Neutral': continue
        ah, aa = ali.get(h, [h.lower()]), ali.get(a, [a.lower()])
        evid = next((ev for x, y, ev in nfl_ev.get(r['gameday'], []) if {x, y} & set(ah) and {x, y} & set(aa)), None)
        if not evid: continue
        t = datetime.fromisoformat(f"{r['gameday']}T{r['gametime'] or '13:00'}").replace(tzinfo=NY).astimezone(timezone.utc)
        k = (h, r['season'])
        if k not in cache:
            lat, lon = EST[h]
            u = (f'https://historical-forecast-api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&start_date={r["season"]}-08-01'
                 f'&end_date={min(datetime.now(timezone.utc).strftime("%Y-%m-%d"), str(int(r["season"]) + 1) + "-02-20")}&hourly=wind_speed_10m&wind_speed_unit=mph&timezone=UTC')
            try:
                js = json.loads(urllib.request.urlopen(u, timeout=60).read()); cache[k] = dict(zip(js['hourly']['time'], js['hourly']['wind_speed_10m']))
            except Exception as ex:
                cache[k] = {}; print('open-meteo', h, r['season'], repr(ex)[:80])
            time.sleep(0.3)
        w = cache[k].get(t.strftime('%Y-%m-%dT%H:00'))
        if w is not None: viento[evid] = w
    print(f'NFL: partidos al aire libre emparejados con Polymarket y con viento previsto: {len(viento)} · con ≥10 mph: {sum(1 for w in viento.values() if w >= 10)}')
except Exception as ex:
    print('viento NFL no disponible:', repr(ex)[:200])

# ---------------------------------------------------------------- celdas y pistas
celda = collections.defaultdict(lambda: [[0, 0.0, 0.0, 0.0, 0.0, 0.0] for _ in range(3)])
pista = collections.defaultdict(lambda: [[0, 0.0, 0.0, 0.0, 0.0, 0.0] for _ in range(3)])


def sumar(a, pnl, stake):
    a[0] += 1; a[1] += pnl; a[2] += stake; a[3] += pnl * pnl; a[4] += pnl * stake; a[5] += stake * stake


def st(a):
    n, sp, ss, sp2, sps, ss2 = a
    if n < 2 or ss <= 0: return n, float('nan'), 0.0
    roi = sp / ss
    return n, 100 * roi, sp / math.sqrt(max(sp2 - 2 * roi * sps + roi * roi * ss2, 1e-9))


for c, mk, pnl, stake in posiciones():
    p = per(mk['t'])
    bq0, pb0, bq1, pb1 = float(c[12]), float(c[11]), float(c[15]), float(c[14])
    if bq0 * pb0 == 0 and bq1 * pb1 == 0: continue
    o = 0 if bq0 * pb0 >= bq1 * pb1 else 1
    pb = pb0 if o == 0 else pb1; tfb = c[10] if o == 0 else c[13]
    fase = 'directo' if (mk['gi'] and tfb and int(tfb) >= mk['gi']) else 'pre'
    lado = lado_txt(mk, o, pb)
    quien = 'persistentes' if c[0] in PERS else 'todos'
    if float(c[9]) == 0:                    # tomador puro
        sumar(celda[(mk['dep'], mk['mt'], lado, fase, min(int(pb * 5), 4))][p], pnl, stake)
    if mk['dep'] == 'nfl' and mk['mt'] in ('totals',) and mk['ev'] in viento and fase == 'pre':
        v = viento[mk['ev']]
        sumar(pista[(f'NFL total, viento {"≥10" if v >= 10 else "<10"} mph → {lado}', quien)][p], pnl, stake)
    if mk['dep'] == 'futbol' and mk['mt'] in ('totals', 'first_half_totals') and fase == 'directo':
        sumar(pista[(f'Fútbol {mk["mt"]} en directo → {lado}', quien)][p], pnl, stake)
    if mk['dep'] == 'futbol' and lado.startswith('empate') and fase == 'directo':
        sumar(pista[(f'Fútbol empate en directo → {lado}', quien)][p], pnl, stake)
    if mk['dep'] == 'futbol' and lado.startswith('empate') and fase == 'pre':
        sumar(pista[(f'Fútbol empate antes del inicio → {lado}', quien)][p], pnl, stake)

print('\nPISTAS con Polymarket (ROI real de las posiciones, comisión y liquidación incluidas):')
for k in sorted(pista):
    print(f'  {k[0]:52s} {k[1]:12s}' + ''.join(f' | {NOM[p]} n {st(pista[k][p])[0]:6d} ROI {st(pista[k][p])[1]:+6.2f} % z {st(pista[k][p])[2]:+5.2f}' for p in range(3)))

probadas, aprobadas = 0, []
for k, A in celda.items():
    s = [st(A[p]) for p in range(3)]
    if min(x[0] for x in s) < 200: continue
    probadas += 1
    if s[0][1] > 0 and s[0][2] > 1 and s[1][1] > 0 and s[1][2] > 1: aprobadas.append((k, s))
print(f'\nCELDAS (tomador puro): probadas {probadas} · pasan ENTRENO y ELEGIR (ROI>0, z>1 en ambos) {len(aprobadas)} · esperadas por azar ≈ {probadas * 0.159 ** 2:.1f}')
ok = 0
for k, s in sorted(aprobadas, key=lambda x: -x[1][2][2]):
    dep, mt, lado, fase, pr = k
    bien = s[2][1] > 0 and s[2][2] > 1.65
    ok += bien
    print(f'  {"APRUEBA" if bien else "no     "} {dep:9s} {mt:28s} {lado:14s} {fase:8s} precio {pr/5:.1f}-{(pr+1)/5:.1f}' + ''.join(f' | {NOM[p]} n {s[p][0]} ROI {s[p][1]:+.2f} % z {s[p][2]:+.2f}' for p in range(3)))
print(f'aprueban el CIEGO (ROI>0, z>1,65): {ok} de {len(aprobadas)} (por azar ≈ {len(aprobadas) * 0.05:.1f})')
print('\nCeldas más grandes por deporte (CIEGO, todas, para ver dónde pierde el público):')
grandes = sorted(celda.items(), key=lambda kv: -kv[1][2][2])[:40]
for k, A in grandes:
    n, roi, z = st(A[2]); print(f'  {k[0]:9s} {k[1]:28s} {k[2]:14s} {k[3]:8s} precio {k[4]/5:.1f}-{(k[4]+1)/5:.1f} | CIEGO n {n} ROI {roi:+.2f} % z {z:+.2f} | ENTRENO ROI {st(A[0])[1]:+.2f} %')
