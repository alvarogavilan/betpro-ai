"""Tenis a fondo · motor común: fases, precio ejecutable, coste y examen ENTRENO / ELEGIR / CIEGO."""
import math, re, time
from collections import defaultdict, Counter
from datetime import datetime, timezone
T = lambda s: datetime.fromisoformat(s).replace(tzinfo=timezone.utc).timestamp()
# Cortes fijados ANTES de mirar resultados (22/12/2026), solo con el nº de partidos por mes: ≈ 47 % / 30 % / 23 %
C1, C2 = T('2026-07-01'), T('2026-10-01')
fase = lambda t: 'E' if t < C1 else 'L' if t < C2 else 'C'
MIN_USD = 5.0
coste = lambda p: p + 0.01 + 0.05 * p * (1 - p)      # 1 céntimo de deslizamiento + comisión del que toma en Polymarket


def compra(ops, lado, a, b, lo=0.02, hi=0.98):
    """Primera compra REAL de «lado» (≥5 $) entre los minutos a y b: (minuto, precio) o None. No usa nada posterior."""
    if not len(ops): return None
    t = ops[:, 0]; i = t.searchsorted(a); j = t.searchsorted(b, 'right')
    for k in range(i, j):
        o = ops[k]
        if o[1] == lado and o[2] * o[3] >= MIN_USD: return (float(o[0]), float(o[2])) if lo <= o[2] <= hi else None
    return None


def ultimo(ops, t, atras=1e9, lado=0):
    """Último precio cruzado del «lado» en el minuto t o antes (referencia, no ejecutable)."""
    if not len(ops): return None
    i = ops[:, 0].searchsorted(t, 'right') - 1
    if i < 0 or t - ops[i, 0] > atras: return None
    p = float(ops[i, 2]); return p if ops[i, 1] == lado else 1 - p


def st(xs):
    n = len(xs)
    if n < 2: return n, 0., 0.
    m = sum(xs) / n; s = math.sqrt(sum((x - m) ** 2 for x in xs) / (n - 1)) or 1.
    return n, 100 * m, m / (s / math.sqrt(n))


class Libro:
    def __init__(s): s.B = defaultdict(lambda: {'E': [], 'L': [], 'C': []}); s.P = defaultdict(list); s.G = defaultdict(lambda: {'E': [], 'L': [], 'C': []}); s.visto = set()
    def pon(s, fam, var, ini, clave, precio, paga, c=None):
        """una apuesta por partido y variante; paga = 1 / 0 / 0,5 (nulo: Polymarket devuelve 0,50)"""
        k = (fam, var, clave)
        if k in s.visto: return
        s.visto.add(k); c = coste(precio) if c is None else c
        s.B[(fam, var)][fase(ini)].append(paga / c - 1); s.P[(fam, var)].append(precio); s.G[(fam, var)][fase(ini)].append(paga - precio)
    def examen(s, P=print, nmin=(80, 40, 60), ver_ciego=True, solo=None, zmin=-9):
        filas = []
        for (f, v), d in s.B.items():
            e, l, c = st(d['E']), st(d['L']), st(d['C'])
            ev = e[0] >= nmin[0] and l[0] >= nmin[1]
            pasa = ev and e[2] > 1 and l[2] > 1
            ap = pasa and c[0] >= nmin[2] and c[1] > 0 and c[2] > 1.65
            filas.append(dict(fam=f, var=v, p=sum(s.P[(f, v)]) / len(s.P[(f, v)]), nE=e[0], roiE=e[1], zE=e[2], nL=l[0], roiL=l[1], zL=l[2], nC=c[0], roiC=c[1], zC=c[2], ev=ev, pasa=pasa, aprueba=ap,
                              dE=100 * sum(s.G[(f, v)]['E']) / max(1, e[0]), dL=100 * sum(s.G[(f, v)]['L']) / max(1, l[0]), dC=100 * sum(s.G[(f, v)]['C']) / max(1, c[0])))
        filas.sort(key=lambda r: (r['fam'], r['var'])); por = defaultdict(list)
        for r in filas: por[r['fam']].append(r)
        for f, rs in por.items():
            P(f'\n== {f}: {len(rs)} variantes, {sum(r["ev"] for r in rs)} con muestra, pasan {sum(r["pasa"] for r in rs)}, aprueban {sum(r["aprueba"] for r in rs) if ver_ciego else "—"}')
            for r in rs:
                if not r['ev'] or max(r['zE'], r['zL']) < zmin: continue
                cz = f' | CIEGO n {r["nC"]:5d} {r["roiC"]:+6.1f} % z {r["zC"]:+5.2f} ({r["dC"]:+.1f} pp)' if ver_ciego and (r['pasa'] or ver_ciego == 'todo') else ''
                P(f'  {r["var"]:52s} p {r["p"]:.2f} | ENTRENO n {r["nE"]:5d} {r["roiE"]:+6.1f} % z {r["zE"]:+5.2f} ({r["dE"]:+.1f} pp) | ELEGIR n {r["nL"]:5d} {r["roiL"]:+6.1f} % z {r["zL"]:+5.2f} ({r["dL"]:+.1f} pp){cz}' + ('  ← pasa' if r['pasa'] else '') + ('  ** APRUEBA' if r['aprueba'] and ver_ciego else ''))
        n, ev, pa = len(filas), sum(r['ev'] for r in filas), sum(r['pasa'] for r in filas)
        P(f'\nTOTAL: {len(por)} familias, {n} variantes ({ev} con muestra) · pasan ENTRENO+ELEGIR {pa} (azar ~{ev * .159 ** 2:.1f})' + (f' · aprueban {sum(r["aprueba"] for r in filas)} (azar ~{ev * .159 ** 2 * .05:.2f})' if ver_ciego else ''))
        return filas


# ---- clasificación de torneos (títulos de Polymarket)
PRINC = re.compile(r'open|roland garros|wimbledon|internazionali|internationaux|masters|championship|classic|international|indoors|cup|finals|grand prix|slam|copa colsanitas|gp sar|linz|criterium', re.I)
GS = re.compile(r'australian open|roland garros|wimbledon|us open', re.I)
TIERRA = re.compile(r"roland garros|bnl d'italia|madrid open|monte carlo|barcelona|clay court|hassan|bucharest open|bmw open|geneva|hamburg|rio open|argentina open|chile open|swedish|swiss open|generali|estoril|croatia|charleston|colsanitas|rouen|iasi open|prague open|strasbourg|lalla meryem|porsche|sao paulo open_|internationaux", re.I)
HIERBA = re.compile(r"wimbledon|halle|hsbc|eastbourne|mallorca championships|stuttgart open|libema|grass court|bad homburg|nottingham|birmingham|ilkley|newport|dublin", re.I)
CUBIERTA = re.compile(r'rolex paris|basel|erste bank|european open|nordic|almaty|moselle|metz|rotterdam|dallas|sud de france|atp world tour finals|next gen|linz|ostrava open|transylvania|porsche|orleans|brest|roanne|bratislava 2|helsinki|champaign|knoxville|charlottesville|sioux falls|drummondville|lincoln|lille|cherbourg|thionville|brieuc|^pau|rennes|mouilleron|chisinau indoors|limoges|angers|andria', re.I)
ALT = {'quito': 2850, 'bogota': 2600, 'colsanitas': 2600, 'la paz': 3650, 'mexico city': 2240, 'metepec': 2620, 'morelos': 1510, 'morelia': 1900, 'san luis potosi': 1860, 'queretaro': 1820, 'guadalajara': 1570, 'kigali': 1570,
       'centurion': 1480, 'cali': 1000, 'bucaramanga': 960, 'segovia': 1000, 'swiss open': 1050, 'courmayeur': 1220, 'brasilia': 1170, 'curitiba': 930, 'bengaluru': 920, 'kitzbuehel': 760, 'generali': 760, 'madrid': 650, 'sao paulo': 760, 'campinas': 690, 'luanda': 0, 'cochabamba': 2560, 'loja': 2060, 'ibague': 1285, 'medellin': 1500, 'tunja': 2800, 'denver': 1600, 'nairobi': 1700, 'addis': 2350, 'arequipa': 2335, 'cuiaba': 0, 'santa cruz': 400}


def nivel(e):
    t = e['torneo']
    if e['junior']: return 'junior'
    if e['dobles']: return 'dobles'
    if 'utr' in e['dep'] or t.startswith('UTR'): return 'utr'
    if 'itf' in e['dep']: return 'itf_f' if e['sexo'] == 'F' else 'itf_m'
    if GS.search(t): return ('gs_clasif_' if e['clasif'] else 'gs_') + ('f' if e['sexo'] == 'F' else 'm')
    pr = PRINC.search(t) or e['dep'] == 'daviscup'
    b = ('wta' if e['sexo'] == 'F' else 'atp') if pr else ('wta125' if e['sexo'] == 'F' else 'challenger')
    return b + ('_clasif' if e['clasif'] and pr else '')


def altitud(t):
    t = t.lower()
    for k, v in ALT.items():
        if k in t: return v
    return 0
