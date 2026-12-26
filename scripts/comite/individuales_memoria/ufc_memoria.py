"""UFC: árbitro, ciudad, comisión, división, hora local, cartel, cambio de división, vuelta rápida y castigo. Uso: python3 -I ufc_memoria.py <ufc.pkl> <nlb.csv> <espn_mma.jsonl.gz>"""
import sys, os, pickle, csv, json, gzip, collections, math
from datetime import date
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import *
F = pickle.load(open(sys.argv[1], 'rb')); X = {}
csv.field_size_limit(10 ** 9)
for r in csv.DictReader(open(sys.argv[2])): X[r['fight_id']] = r
hora = {}
for l in gzip.open(sys.argv[3], 'rt'):
    e = json.loads(l)
    if e['lig'] == 'ufc' and e['c']:
        hs = [c['f'] or e['f'] for c in e['c']]; hora[max(hs)[:10]] = max(hs); hora.setdefault(min(hs)[:10], max(hs))
UT = dict(Brazil=-3, Canada=-5, Mexico=-6, England=0, Scotland=0, Ireland=0, France=1, Germany=1, Sweden=1, Poland=1, Netherlands=1, Denmark=1, Russia=3, Australia=10, China=8, Singapore=8, Japan=9)
UT.update({'United Kingdom': 0, 'United Arab Emirates': 4, 'Saudi Arabia': 3, 'South Korea': 9, 'New Zealand': 12, 'USA': -5, 'Azerbaijan': 4, 'Qatar': 3})
OE = {'Las Vegas', 'Los Angeles', 'Anaheim', 'Inglewood', 'San Diego', 'Sacramento', 'San Jose', 'Seattle', 'Portland', 'Vancouver', 'Glendale', 'Phoenix', 'Salt Lake City', 'Denver'}
PESO = ['strawweight', 'flyweight', 'bantamweight', 'featherweight', 'lightweight', 'welterweight', 'middleweight', 'lightheavyweight', 'heavyweight']
F.sort(key=lambda x: (x['f'], x['id'])); ultdiv = {}; HR = collections.defaultdict(list)
for x in F:
    r = X.get(x['id'], {}); x['d'] = str(x['f']); x['ref'] = (r.get('referee_ufcstats') or r.get('referee_mmad') or None); x['ref'] = None if x['ref'] in ('', 'Unknown') else x['ref']
    x['jur'] = r.get('jurisdiction') or None; x['pos'] = r.get('card_position') or None
    h = hora.get(x['d']); u = UT.get(x['pais']); u = -8 if x['ciudad'] in OE else u
    x['hl'] = None if h is None or u is None else ((int(h[11:13]) + u) % 24) // 3
    dv = x['div'].replace('womens', ''); i = PESO.index(dv) if dv in PESO else None; x['cam'] = [0, 0]
    for k in (0, 1):
        a = ultdiv.get(x['fid'][k])
        if a is not None and i is not None: x['cam'][k] = (i > a) - (i < a)
        if i is not None: ultdiv[x['fid'][k]] = i
    P = x['prev']; x['paro'] = [(x['f'] - p[-1]['f']).days if p else None for p in P]; x['cast'] = [bool(p) and p[-1]['rec'] >= 90 and (x['f'] - p[-1]['f']).days < 150 for p in P]
    x['luch'] = [sum(h['td'] for h in p) / max(1, sum(h['dur'] for h in p)) * 900 if len(p) >= 2 else None for p in P]; x['vol'] = [sum(h['sig'] for h in p) / max(1, sum(h['dur'] for h in p)) * 60 if len(p) >= 2 else None for p in P]
print('combates', len(F), 'con árbitro', sum(x['ref'] is not None for x in F), 'hora', sum(x['hl'] is not None for x in F), collections.Counter(x['pos'] for x in F).most_common(4))
# --- costumbre del árbitro: finalizaciones − esperadas por división y nº de asaltos (tasa acumulada hasta el día anterior)
B = [x for x in F if x['fin'] in ('decision', 'ko_tko', 'submission') and x['d'] >= '2010']; S = collections.defaultdict(lambda: [10, 5.0]); i = 0
while i < len(B):
    j = i
    while j < len(B) and B[j]['d'] == B[i]['d']: B[j]['ef'] = (lambda s: s[1] / s[0])(S[(B[j]['div'], B[j]['rds'])]); j += 1
    for q in range(i, j): s = S[(B[q]['div'], B[q]['rds'])]; s[0] += 1; s[1] += B[q]['fin'] != 'decision'
    i = j
for x, m, mk in zip(B, memoria(B, lambda x: x['ref'], lambda x: (x['fin'] != 'decision') - x['ef'], k=40), memoria(B, lambda x: x['ref'], lambda x: (x['fin'] == 'ko_tko') - x['ef'] * .6, k=40)): x['para'] = m
# ================= total de asaltos
T = [x for x in F if x.get('tot') and x['dur'] and x['fin'] in ('decision', 'ko_tko', 'submission') and 1.2 < x['tot'][1] < 6 and 1.2 < x['tot'][2] < 6]
for x in T: x['pm'] = (1 / x['tot'][1]) / (1 / x['tot'][1] + 1 / x['tot'][2]); x['y'] = float(x['dur'] > x['tot'][0] * 300); x['r'] = x['y'] - x['pm']
class Doble(Estudio):   # cada variante de memoria se prueba también en contra (enmienda 1)
    def add(s, fam, var, ap):
        super().add(fam, var, [a[0] for a in ap])
        if 'solo' not in var and '→ M' not in var and 'a favor' not in var and 'en contra' not in var: super().add(fam + ' · CONTRA', var, [a[1] for a in ap])
E = Doble('UFC total de asaltos', cortes([x['d'] for x in T]))
def ap(x, over, c): return ap_(x, over, c), ap_(x, not over, c)
def ap_(x, over, c): return (x['d'], x['d'], 1, (x['tot'][1] if over else x['tot'][2]) if (x['y'] == 1) == over else 0, c)
def fam(nom, cat, us=(.03, .06), **kw):
    M = memoria(T, cat, lambda x: x['r'], **kw)
    for u in us: E.add(nom, f'memoria ≥{u}', [ap(x, m > 0, cat(x)) for x, m in zip(T, M) if m is not None and abs(m) >= u])
    for s, o in ((True, 'Más'), (False, 'Menos')): E.add(nom, f'memoria ≥{us[0]} solo {o}', [ap(x, s, cat(x)) for x, m in zip(T, M) if m is not None and (m if s else -m) >= us[0]])
fam('A1 árbitro contra la línea', lambda x: x['ref']); 
for u in (.02, .04):
    E.add('A2 árbitro que para', f'costumbre ≥{u} → según signo', [ap(x, x['para'] < 0, x['ref']) for x in T if x.get('para') is not None and abs(x['para']) >= u])
    E.add('A2 árbitro que para', f'para mucho ≥{u} → Menos', [ap(x, False, x['ref']) for x in T if x.get('para') is not None and x['para'] >= u]); E.add('A2 árbitro que para', f'deja seguir ≥{u} → Más', [ap(x, True, x['ref']) for x in T if x.get('para') is not None and x['para'] <= -u])
fam('A3 ciudad', lambda x: x['ciudad'] or None); fam('A4 comisión', lambda x: x['jur']); fam('A5 división', lambda x: x['div']); fam('A6 hora local', lambda x: x['hl']); fam('A8 puesto en el cartel', lambda x: x['pos'])
H = collections.defaultdict(list); M = []; i = 0
while i < len(T):
    j = i
    while j < len(T) and T[j]['d'] == T[i]['d']: M.append(sum(sum(H[z]) / (len(H[z]) + 5) for z in T[j]['fid']) if all(len(H[z]) >= 2 for z in T[j]['fid']) else None); j += 1
    for q in range(i, j):
        for z in T[q]['fid']: H[z].append(T[q]['r'])
    i = j
for u in (.05, .15): E.add('A7 los dos luchadores', f'suma ≥{u}', [ap(x, m > 0, x['fid'][0]) for x, m in zip(T, M) if m is not None and abs(m) >= u])
def lados(nom, et, cond):
    for o, n in ((True, 'Más'), (False, 'Menos')): E.add(nom, f'{et} → {n}', [ap(x, o, x['d'][:4]) for x in T if cond(x)])
lados('A9 cambio de división', 'alguno sube', lambda x: 1 in x['cam']); lados('A9 cambio de división', 'alguno baja', lambda x: -1 in x['cam'])
lados('A10 vuelta rápida', '≤45 d', lambda x: any(p is not None and p <= 45 for p in x['paro'])); lados('A11 castigo reciente', '≥90 golpes <150 d', lambda x: any(x['cast']))
E.cerrar()
# ================= ganador, peor cuota
G = [x for x in F if None not in x['ci'] and x['res'] in 'WL']
for x in G:
    q = [1 / c[1] for c in x['ci']]; x['pf'] = [a / sum(q) for a in q]; x['fv'] = 0 if x['pf'][0] >= x['pf'][1] else 1; x['yy'] = [float(x['res'] == 'W'), float(x['res'] == 'L')]
W = Doble('UFC ganador a la peor cuota', ('2020-01-01', '2023-01-01'))
def apw(x, k, c): return apw_(x, k, c), apw_(x, 1 - k, c)
def apw_(x, k, c): return (x['d'], x['id'], 1, x['ci'][k][0] if x['yy'][k] else 0, c)
def famw(nom, cat, lado, us=(.03, .06)):
    """lado(x) = luchador de referencia (0/1/None). Se apuesta por él si la memoria es positiva y contra él si es negativa."""
    L = [x for x in G if lado(x) is not None]; M = memoria(L, cat, lambda x: x['yy'][lado(x)] - x['pf'][lado(x)])
    for u in us:
        for s, n in ((0, 'según signo'), (1, 'solo a favor'), (-1, 'solo en contra')): W.add(nom, f'memoria ≥{u} {n}', [apw(x, lado(x) if m > 0 else 1 - lado(x), cat(x)) for x, m in zip(L, M) if m is not None and abs(m) >= u and (s == 0 or m * s > 0)])
fv = lambda x: x['fv']; fa = {'árbitro': lambda x: x['ref'], 'ciudad': lambda x: x['ciudad'] or None, 'comisión': lambda x: x['jur'], 'división': lambda x: x['div'], 'hora local': lambda x: x['hl'], 'cartel': lambda x: x['pos']}
for i, (n, c) in enumerate(fa.items()): famw(f'W{i + 1} favorito · {n}', c, fv)
dif = lambda v, u: lambda x: None if None in x[v] or abs(x[v][0] - x[v][1]) < u else int(x[v][1] > x[v][0])
famw('W7 derribador · árbitro', fa['árbitro'], dif('luch', 1.5)); famw('W8 derribador · comisión', fa['comisión'], dif('luch', 1.5)); famw('W9 volumen · comisión', fa['comisión'], dif('vol', 1.0))
H = collections.defaultdict(list); M = []; i = 0
while i < len(G):
    j = i
    while j < len(G) and G[j]['d'] == G[i]['d']: a = [sum(H[z]) / (len(H[z]) + 5) if len(H[z]) >= 3 else None for z in G[j]['fid']]; M.append(None if None in a else a[0] - a[1]); j += 1
    for q in range(i, j):
        for k in (0, 1): H[G[q]['fid'][k]].append(G[q]['yy'][k] - G[q]['pf'][k])
    i = j
for u in (.1, .2):
    for s, n in ((1, 'a favor de la mejor memoria'), (-1, 'en contra')): W.add('W10 memoria del luchador', f'dif ≥{u} {n}', [apw(x, 0 if m * s > 0 else 1, x['fid'][0]) for x, m in zip(G, M) if m is not None and abs(m) >= u])
def uno(nom, et, c):
    for s, n in ((0, 'a favor'), (1, 'en contra')): W.add(nom, f'{et} → {n}', [apw(x, k ^ s, x['d'][:4]) for x in G for k in (0, 1) if c(x, k) and not c(x, 1 - k)])
uno('W11 cambio de división', 'sube', lambda x, k: x['cam'][k] == 1); uno('W11 cambio de división', 'baja', lambda x, k: x['cam'][k] == -1); uno('W12 vuelta rápida', '≤45 d', lambda x, k: x['paro'][k] is not None and x['paro'][k] <= 45); uno('W13 castigo reciente', '≥90 golpes <150 d', lambda x, k: x['cast'][k])
W.cerrar()
if len(sys.argv) > 4: pickle.dump((E.V, E.c, W.V, W.c), open(sys.argv[4], 'wb'))
