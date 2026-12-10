"""Base de partidos para el modelo JUSTO de goles en directo (independiente de los precios de Polymarket).
Fuentes: (1) ESPN 20 ligas 2005-26 (release biblioteca-datos, pago_anticipado__espn_<liga>.jsonl.gz) unidas a las cuotas de
cierre de football-data.co.uk (1X2 y Más/Menos 2,5) desde 2021-22; (2) base_justa.jsonl.gz de empate_vivo_hist (ESPN ~70 ligas
2023-26 con football-data). Minuto de cada gol como en ESPN: 45+2 -> 45,02; 90+3 -> 90,03. Sin prórroga.
Uso: python3 -I base_goles.py <dir_espn_pago> <dir_football_data> <base_justa.jsonl.gz> <salida.jsonl.gz>"""
import sys, os, re, json, gzip, glob, csv, unicodedata, difflib
from datetime import datetime, timedelta
from collections import defaultdict, Counter
DIR_ESPN, FD, BJ, OUT = sys.argv[1:5]
FD_DE = {'eng.1': 'E0', 'eng.2': 'E1', 'eng.3': 'E2', 'eng.4': 'E3', 'eng.5': 'EC', 'sco.1': 'SC0', 'sco.2': 'SC1', 'ger.1': 'D1', 'ger.2': 'D2',
         'ita.1': 'I1', 'ita.2': 'I2', 'esp.1': 'SP1', 'esp.2': 'SP2', 'fra.1': 'F1', 'fra.2': 'F2', 'ned.1': 'N1', 'bel.1': 'B1', 'por.1': 'P1',
         'tur.1': 'T1', 'gre.1': 'G1'}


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
    return max(len(ta & tb) / max(1, min(len(ta), len(tb))) * 0.9, difflib.SequenceMatcher(None, a, b).ratio())


def f(x):
    try:
        v = float(x); return v if v > 1.01 else None
    except Exception: return None


cuotas = defaultdict(list)
for ruta in glob.glob(os.path.join(FD, '*.csv')):
    with open(ruta, encoding='utf-8-sig', errors='ignore') as fh:
        for r in csv.DictReader(fh):
            try:
                dd, mm, yy = r['Date'].split('/'); yy = int(yy); yy += 2000 if yy < 100 else 0
                fe = datetime(yy, int(mm), int(dd))
            except Exception: continue
            h, a = r.get('HomeTeam'), r.get('AwayTeam')
            tri = None
            for k in ('AvgC', 'PSC', 'B365C', 'Avg', 'PS', 'B365'):
                o = [f(r.get(k + s)) for s in 'HDA']
                if all(o): tri = o; break
            pov = None
            for k in ('AvgC', 'PC', 'B365C', 'Avg', 'P', 'B365'):
                oo, ou = f(r.get(k + '>2.5')), f(r.get(k + '<2.5'))
                if oo and ou: pov = (1 / oo) / (1 / oo + 1 / ou); break
            if not tri or not h: continue
            s = sum(1 / x for x in tri)
            cuotas[(r.get('Div'), fe.strftime('%Y%m%d'))].append((h, a, *[(1 / x) / s for x in tri], pov))
print('football-data: partidos', sum(len(v) for v in cuotas.values()), flush=True)


def minuto(clock, seg):
    m = re.match(r"\s*(\d+)'?\s*(?:\+\s*(\d+))?", str(clock or ''))
    if m: return int(m.group(1)) + (min(int(m.group(2)), 30) / 100 if m.group(2) else 0)
    return int(seg // 60) + 1 if seg is not None else None


base = {}; mot = Counter(); unidos = Counter()
for ruta in sorted(glob.glob(os.path.join(DIR_ESPN, 'pago_anticipado__espn_*.jsonl.gz'))):
    liga = re.search(r'espn_(.+)\.jsonl\.gz', ruta).group(1); div = FD_DE.get(liga)
    for l in gzip.open(ruta, 'rt'):
        r = json.loads(l)
        g = [[minuto(x[2], x[0]), x[1]] for x in r['g']]
        if any(x[0] is None or x[1] not in 'lv' for x in g): mot['gol sin minuto/lado'] += 1; continue
        if (sum(x[1] == 'l' for x in g), sum(x[1] == 'v' for x in g)) != (r['gl'], r['gv']): mot['goles no cuadran'] += 1; continue
        if any(x[0] >= 91 for x in g): mot['prórroga'] += 1; continue
        pre = None
        if div and r['f'] >= '2021-07':
            d0 = datetime.fromisoformat(r['f'].replace('Z', '')); mejor = None
            for k in (0, -1, 1):
                for (h, a, pH, pD, pA, pov) in cuotas.get((div, (d0 + timedelta(days=k)).strftime('%Y%m%d')), []):
                    s1, s2 = sim(h, r['l']), sim(a, r['v'])
                    if min(s1, s2) < 0.45: continue
                    sc = s1 + s2 - 0.1 * abs(k)
                    if not mejor or sc > mejor[0]: mejor = (sc, pH, pD, pA, pov)
            if mejor and mejor[0] >= 1.2: pre = [round(x, 4) if x else None for x in mejor[1:]]; unidos[liga] += 1
        base[str(r['id'])] = dict(id=str(r['id']), liga=liga, fecha=r['f'], gl=r['gl'], gv=r['gv'], goles=sorted(g), rojas=[[int(x[0] // 60) + 1, x[1]] for x in r.get('r') or []], pre=pre)
print('ESPN 20 ligas:', len(base), dict(mot), '· con cuotas', sum(unidos.values()), flush=True)
n2 = 0
for l in gzip.open(BJ, 'rt'):
    r = json.loads(l); i = r['id'].split(':')[-1]
    if i in base and (base[i]['pre'] or not r.get('pre')): continue
    if any(x[0] >= 91 for x in r['goles']): continue
    base[i] = dict(id=i, liga=r['liga'], fecha=r['fecha'], gl=r['gl'], gv=r['gv'], goles=sorted(r['goles']), rojas=None, pre=r.get('pre')); n2 += 1
with gzip.open(OUT, 'wt') as o:
    for r in sorted(base.values(), key=lambda r: r['fecha']): o.write(json.dumps(r, separators=(',', ':')) + '\n')
c = Counter((r['pre'] is not None and r['pre'][3] is not None) for r in base.values())
print('base_justa añade/actualiza', n2, '· total', len(base), '· con 1X2 y Más/Menos 2,5', c[True], flush=True)
