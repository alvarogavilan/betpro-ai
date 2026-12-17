"""Directo mundial · idea 2 (Choi y Hui 2014; Ötting et al.): tras un gol del NO FAVORITO, ¿el mercado sobrerreacciona y
conviene volver al favorito al reabrir?
Datos: futbol_ops.jsonl.gz (descarga_futbol.py: operaciones reales del que toma, ganador y empate) + espn_poly_todo
(minuto y equipo de cada gol, ESPN). Nada del final del partido ni del volumen total entra en la selección:
 - favorito / no favorito por la mediana de las compras de -30 a 0 min (antes del saque);
 - liquidez exigida SOLO con lo negociado antes del saque (≥ 300 $ en los mercados del partido, fija, no es variante);
 - instante del gol detectado en las propias operaciones (primera caída ≥ 0,06 del favorito en la ventana del minuto de ESPN);
 - se descarta el gol si hubo otro gol (ESPN) en los 6 minutos siguientes (se sabría al comprar) o en los 8 anteriores.
Compra: PRIMERA compra real del lado elegido entre +a y +b min tras la detección (precio pagado por un tomador real).
Coste por acción: p + 0,01 + 0,05·p·(1−p) (comisión de tomador de Polymarket deportes + 1 céntimo de deslizamiento).
Variantes: sorpresa (previa del que marca ≤ 0,25/0,30/0,35) × minuto (1-30/31-60/61-80) × ventana (+1-3/+3-6)
× lado (favorito gana / doble oportunidad = «No» del no favorito / y, como familia espejo, «Sí» del que marca) = 54. Un apunte por partido y variante (primer gol válido).
Protocolo: por fecha ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 %; pasa si z>1 en ENTRENO y ELEGIR (n≥30); aprueba si CIEGO
ROI>0 y z>1,65 (n≥30). ROI>30 % = sospechoso.
Uso: python3 -I gol_sorpresa.py <futbol_ops.jsonl.gz> <espn_poly_todo.jsonl.gz> <salida.txt>"""
import sys, json, gzip, math, re, statistics as st, unicodedata, difflib, bisect
from collections import Counter, defaultdict
OPS, ESP, OUT = sys.argv[1:4]
LOG = []


def P(*a):
    s = ' '.join(str(x) for x in a); LOG.append(s); print(s, flush=True)


def norm(x):
    x = unicodedata.normalize('NFKD', str(x)).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', ' ', re.sub(r'\b(fc|cf|afc|sc|ac|cd|club|de|the)\b', ' ', x)).strip()


def sim(a, b):
    a, b = norm(a), norm(b)
    if not a or not b: return 0
    if a == b or a in b or b in a: return 1
    return difflib.SequenceMatcher(None, a, b).ratio()


def goles_validos(r):
    g = [x for x in r['goles'] if x and x[0] is not None]
    try: gl, gv = int(r['gl']), int(r['gv'])
    except Exception: return None
    if (sum(x[1] == 'l' for x in g), sum(x[1] == 'v' for x in g)) != (gl, gv):
        g = [[x[0], {'l': 'v', 'v': 'l'}.get(x[1], x[1])] + list(x[2:]) if len(x) > 2 and x[2] else x for x in g]
        if (sum(x[1] == 'l' for x in g), sum(x[1] == 'v' for x in g)) != (gl, gv): return None
    return [(x[0], x[1]) for x in g if x[0] < 91]


t_prog = lambda m: m if m < 46 else m + 17
coste = lambda p, s=0.01: p + s + 0.05 * p * (1 - p)
esp = {}
for l in gzip.open(ESP, 'rt'):
    r = json.loads(l)
    if r.get('ok'): esp[r['id']] = r

chk = Counter(); BETS = []   # (inicio, variante, retorno por $ , p)
UMB = (0.25, 0.30, 0.35); BANDAS = ((1, 30), (31, 60), (61, 80)); VENT = ((1, 3), (3, 6))
for linea in gzip.open(OPS, 'rt'):
    e = json.loads(linea); chk['partidos'] += 1
    if not e.get('ok'): chk['sin gamma'] += 1; continue
    r = esp.get(str(e['id']))
    if not r: chk['sin ESPN'] += 1; continue
    gs = goles_validos(r)
    if gs is None: chk['goles incoherentes'] += 1; continue
    eq = {}; emp = None
    for m in e['mercados']:
        if [str(x).lower() for x in m['lados']] != ['yes', 'no']: continue
        if re.search(r'draw|empate|\btie\b', str(m['pregunta']) + str(m['grupo']), re.I): emp = m; continue
        sl, sv = sim(m['grupo'] or m['pregunta'], r['local']), sim(m['grupo'] or m['pregunta'], r['visitante'])
        if max(sl, sv) < 0.5 or abs(sl - sv) < 0.1: continue
        eq['l' if sl > sv else 'v'] = m
    if len(eq) != 2: chk['sin mercados de los dos equipos'] += 1; continue
    try: fin = {k: float(m['final'][0]) for k, m in eq.items()}
    except Exception: chk['sin resolución'] += 1; continue
    if any(0.02 < v < 0.98 for v in fin.values()): chk['sin resolución'] += 1; continue
    # serie del «sí» de cada equipo con todas las operaciones (comprar No a q equivale a Sí a 1-q)
    ser = {k: sorted((o[0], o[2] if o[1] == 0 else 1 - o[2]) for o in m['ops']) for k, m in eq.items()}
    pre = {}
    for k in eq:
        v = [p for t, p in ser[k] if -30 <= t <= 0]
        if len(v) >= 2: pre[k] = st.median(v)
    if len(pre) != 2: chk['sin precio previo'] += 1; continue
    nocional = sum(o[2] * o[3] for m in e['mercados'] for o in m['ops'] if -30 <= o[0] <= 0)
    if nocional < 300: chk['poca liquidez antes del saque'] += 1; continue
    fav = max(pre, key=pre.get); dog = 'v' if fav == 'l' else 'l'
    if pre[dog] > max(UMB): chk['sin no favorito ≤0,35'] += 1; continue
    usados = set()
    for gi, (mi, lado) in enumerate(gs):
        if lado != dog or not 1 <= mi <= 80: continue
        if any(j != gi and mi - 8 <= gs[j][0] <= mi + 6 for j in range(len(gs))): chk['gol con otro gol cerca'] += 1; continue
        tp = t_prog(mi)
        sf = [(t, p) for t, p in ser[fav] if tp - 4 <= t <= tp + 16]
        tau = None
        for t, p in sf:
            prev = [q for tt, q in ser[fav] if t - 10 <= tt < t - 0.5]
            if len(prev) >= 2 and p <= st.median(prev) - 0.06: tau = t; break
        if tau is None: chk['gol sin caída detectada'] += 1; continue
        chk['goles del no favorito con caída detectada'] += 1
        banda = next((b for b in BANDAS if b[0] <= mi <= b[1]), None)
        for a, b in VENT:
            for lado_ap in ('fav', 'doble', 'marca'):
                mk = eq[fav] if lado_ap == 'fav' else eq[dog]
                quiero = 0 if lado_ap in ('fav', 'marca') else 1
                comp = [o for o in mk['ops'] if tau + a <= o[0] <= tau + b and o[1] == quiero and 0.05 <= o[2] <= 0.95]
                if not comp: continue
                p = comp[0][2]
                gana = fin[fav] > 0.5 if lado_ap == 'fav' else fin[dog] < 0.5 if lado_ap == 'doble' else fin[dog] > 0.5
                for u in UMB:
                    if pre[dog] > u: continue
                    var = f'previa≤{u:.2f} min {banda[0]}-{banda[1]} +{a}-{b} {lado_ap}'
                    if var in usados: continue
                    usados.add(var)
                    c = coste(p); c0 = coste(p, 0)
                    BETS.append((e['inicio'], var, (1 - c) / c if gana else -1.0, p, (1 - c0) / c0 if gana else -1.0, pre[dog], mi))
P('Control:', dict(chk))
for lado_ap in ('fav', 'doble', 'marca'):
    bb = [b for b in BETS if b[1].startswith('previa≤0.35') and b[1].endswith(lado_ap) and '+1-3' in b[1]]
    if bb: P(f'Calibración {lado_ap}: precio medio {st.mean(b[3] for b in bb):.3f} · acierto {st.mean(1 if b[2] > 0 else 0 for b in bb):.3f} (n {len(bb)})')
if not BETS: P('sin apuestas'); open(OUT, 'w').write('\n'.join(LOG)); sys.exit()
tt = sorted(set(b[0] for b in BETS)); n = len(tt); c1, c2 = tt[n // 2], tt[3 * n // 4]
import time as _t
P(f'Apuestas {len(BETS)} en {n} partidos · ENTRENO < {_t.strftime("%Y-%m-%d", _t.gmtime(c1))} ≤ ELEGIR < {_t.strftime("%Y-%m-%d", _t.gmtime(c2))} ≤ CIEGO')


def stats(xs):
    n = len(xs)
    if n < 2: return dict(n=n, roi=0.0, z=0.0)
    m = sum(xs) / n; sd = math.sqrt(sum((x - m) ** 2 for x in xs) / (n - 1)) or 1
    return dict(n=n, roi=100 * m, z=m / (sd / math.sqrt(n)))


por = defaultdict(lambda: {'E': [], 'L': [], 'C': [], 'C0': [], 'p': []})
for t0, var, rr, p, r0, pd, mi in BETS:
    k = 'E' if t0 < c1 else 'L' if t0 < c2 else 'C'
    por[var][k].append(rr); por[var]['p'].append(p)
    if k == 'C': por[var]['C0'].append(r0)
SEL = []; APR = []; zc = 0
for var in sorted(por):
    d = por[var]; e, l, c = stats(d['E']), stats(d['L']), stats(d['C'])
    pasa = e['n'] >= 30 and l['n'] >= 30 and e['z'] > 1 and l['z'] > 1
    ap = pasa and c['n'] >= 30 and c['roi'] > 0 and c['z'] > 1.65
    zc += c['z'] > 1.65
    if pasa: SEL.append(var)
    if ap: APR.append(var)
    P(f'  {var:34s} p medio {st.mean(d["p"]):.2f} | ENTRENO n {e["n"]:4d} ROI {e["roi"]:+6.1f} z {e["z"]:+5.2f} | ELEGIR n {l["n"]:4d} ROI {l["roi"]:+6.1f} z {l["z"]:+5.2f}'
      f' | CIEGO n {c["n"]:4d} ROI {c["roi"]:+6.1f} z {c["z"]:+5.2f} (sin el céntimo {stats(d["C0"])["roi"]:+6.1f})' + ('  ← pasa' if pasa else '') + ('  ** APRUEBA' if ap else ''))
# referencia global: todas las compras al favorito tras gol del no favorito, sin cortes
for lado_ap in ('fav', 'doble', 'marca'):
    xs = [b[2] for b in BETS if b[1].startswith('previa≤0.35') and b[1].endswith(lado_ap) and '+1-3' in b[1]]
    s = stats(xs); P(f'Global (previa ≤0,35, +1-3, {lado_ap}, todos los minutos y fechas): n {s["n"]} ROI {s["roi"]:+.1f} z {s["z"]:+.2f}')
NV = len(por)
P(f'Variantes: {NV}. Pasan ENTRENO+ELEGIR: {len(SEL)} (azar ~{NV * 0.159 ** 2:.1f}). Aprueban: {len(APR)} (azar ~{NV * 0.159 ** 2 * 0.05:.2f}) {APR or "ninguna"}')
P(f'Todas en el ciego sin selección: {zc} con z>1,65 de {NV} (azar ~{0.05 * NV:.1f}).')
open(OUT, 'w').write('\n'.join(LOG) + '\n')
