"""Base del modelo justo del empate en directo (independiente de los precios de Polymarket).
Partidos ESPN con goles por equipo y minuto (release biblioteca-datos, ficheros vivo__*.jsonl.gz, 2023-2026, ~70 ligas)
+ cuotas de cierre 1X2 de football-data.co.uk (mmz4281 y new/) unidas por liga, fecha (±1 día) y nombres.
Solo partidos cuyos goles por equipo cuadran con el marcador final y sin prórroga.
Uso: python3 -I base_justa.py <dir_vivo> <dir_fd> <salida.jsonl.gz>"""
import sys, os, json, gzip, glob, csv, re, unicodedata, difflib
from datetime import datetime, timedelta
from collections import defaultdict, Counter
VIVO, FD, OUT = sys.argv[1:4]
FD_DE = {'eng.1': 'E0', 'eng.2': 'E1', 'eng.3': 'E2', 'eng.4': 'E3', 'eng.5': 'EC', 'sco.1': 'SC0', 'sco.2': 'SC1', 'ger.1': 'D1', 'ger.2': 'D2',
         'ita.1': 'I1', 'ita.2': 'I2', 'esp.1': 'SP1', 'esp.2': 'SP2', 'fra.1': 'F1', 'fra.2': 'F2', 'ned.1': 'N1', 'bel.1': 'B1', 'por.1': 'P1',
         'tur.1': 'T1', 'gre.1': 'G1', 'arg.1': 'ARG', 'bra.1': 'BRA', 'usa.1': 'USA', 'jpn.1': 'JPN', 'aut.1': 'AUT', 'sui.1': 'SWZ', 'den.1': 'DNK',
         'swe.1': 'SWE', 'rou.1': 'ROU', 'rus.1': 'RUS', 'chn.1': 'CHN', 'nor.1': 'NOR', 'pol.1': 'POL', 'irl.1': 'IRL', 'mex.1': 'MEX', 'fin.1': 'FIN'}


def norm(x):
    x = unicodedata.normalize('NFKD', str(x)).encode('ascii', 'ignore').decode().lower().replace("'", '')
    x = re.sub(r'\b(fc|cf|afc|sc|ac|cd|ud|sd|club|de|the|cfc|ssc|as|rc|rcd|fk|sk|nk|bk|if|ik|vfl|vfb|tsg|sv|ca|cr|se|ec|us|ss|calcio|1)\b', ' ', x)
    return re.sub(r'[^a-z0-9]+', ' ', x).strip()


def sim(a, b):
    a, b = norm(a), norm(b)
    if not a or not b: return 0.0
    if a == b: return 1.0
    if a in b or b in a: return 0.9
    ta, tb = set(a.split()), set(b.split())
    j = len(ta & tb) / max(1, min(len(ta), len(tb)))
    return max(j * 0.9, difflib.SequenceMatcher(None, a, b).ratio())


def f(x):
    try:
        v = float(x); return v if v > 1.01 else None
    except Exception: return None


# ---------------- football-data
cuotas = defaultdict(list)   # (div, fecha) -> [(local, visitante, pH, pD, pA, pOver)]
for ruta in glob.glob(os.path.join(FD, '*.csv')):
    nb = os.path.basename(ruta)
    with open(ruta, encoding='utf-8-sig', errors='ignore') as fh:
        for r in csv.DictReader(fh):
            try:
                dd, mm, yy = r['Date'].split('/'); yy = int(yy); yy += 2000 if yy < 100 else 0
                fe = datetime(yy, int(mm), int(dd))
            except Exception: continue
            if fe.year < 2023: continue
            div = r.get('Div') or nb[4:-4]
            if nb.startswith('new_'): div = nb[4:-4]
            h, a = (r.get('HomeTeam') or r.get('Home')), (r.get('AwayTeam') or r.get('Away'))
            tri = None
            for k in ('AvgC', 'PSC', 'B365C', 'Avg', 'PS', 'B365'):
                o = [f(r.get(k + s)) for s in 'HDA']
                if all(o): tri = o; break
            if not tri or not h: continue
            s = sum(1 / x for x in tri); pH, pD, pA = [(1 / x) / s for x in tri]
            pov = None
            for k in ('AvgC', 'PC', 'B365C', 'Avg', 'P', 'B365'):
                oo, ou = f(r.get(k + '>2.5')), f(r.get(k + '<2.5'))
                if oo and ou: pov = (1 / oo) / (1 / oo + 1 / ou); break
            cuotas[(div, fe.strftime('%Y%m%d'))].append((h, a, pH, pD, pA, pov))
print('football-data: fechas×liga', len(cuotas), '· partidos', sum(len(v) for v in cuotas.values()))

# ---------------- ESPN
n = 0; motivo = Counter(); out = gzip.open(OUT, 'wt'); vistos = set(); unidos = Counter()
for ruta in sorted(glob.glob(os.path.join(VIVO, '*.jsonl.gz'))):
    for linea in gzip.open(ruta, 'rt'):
        try: r = json.loads(linea)
        except Exception: continue
        if r['id'] in vistos: continue
        vistos.add(r['id'])
        g = [[x[0], x[2]] for x in r['ev'] if x[1] == 'G']
        gl, gv = r.get('gl'), r.get('gv')
        if gl is None or gv is None or gl != gl: motivo['sin marcador'] += 1; continue
        if sum(1 for x in g if x[1] == 'l') != gl or sum(1 for x in g if x[1] == 'v') != gv: motivo['goles no cuadran'] += 1; continue
        if any(x[0] >= 91 and abs(x[0] - round(x[0])) < 1e-9 for x in g) or any(x[0] > 120 for x in g): motivo['prórroga'] += 1; continue
        # cuotas
        pre = None; div = FD_DE.get(r['liga'])
        if div:
            d0 = datetime.fromisoformat(r['fecha'].replace('Z', ''))
            mejor = None
            for k in (0, -1, 1):
                for (h, a, pH, pD, pA, pov) in cuotas.get((div, (d0 + timedelta(days=k)).strftime('%Y%m%d')), []):
                    s1, s2 = sim(h, r['local']), sim(a, r['visitante'])
                    if min(s1, s2) < 0.45: continue
                    sc = s1 + s2 - 0.1 * abs(k)
                    if not mejor or sc > mejor[0]: mejor = (sc, pH, pD, pA, pov)
            if mejor and mejor[0] >= 1.2: pre = [round(x, 4) if x else None for x in mejor[1:]]; unidos[r['liga']] += 1
        out.write(json.dumps(dict(id=r['id'], liga=r['liga'], fecha=r['fecha'], gl=gl, gv=gv, goles=g, pre=pre), separators=(',', ':')) + '\n'); n += 1
out.close()
print('partidos válidos', n, '· descartes', dict(motivo), '· con cuotas', sum(unidos.values()))
print('con cuotas por liga', sorted(unidos.items()))
