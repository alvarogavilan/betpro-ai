"""Directo mundial · idea 4: tenis en directo, el NO FAVORITO gana el 1.er set -> comprar su victoria (Polymarket).
Datos: tenis_ops.jsonl.gz (descarga_tenis.py): operaciones reales del que toma en el ganador del partido y en el mercado
«ganador del 1.er set» (tennis_first_set_winner).
 - Favorito / no favorito: mediana de las operaciones del ganador de -60 a 0 min (antes del inicio programado).
 - Fin del 1.er set (sin mirar el futuro): primera operación del mercado del 1.er set en la que un jugador vale ≥ 0,97.
   Si ese jugador es el no favorito -> señal (aunque luego el set se le escapara: no se usa la resolución del set).
 - Compra: PRIMERA compra real del no favorito en el ganador del partido entre +a y +b min tras la señal, precio 0,30-0,85.
 - Coste por acción: p + 0,01 + 0,05·p·(1−p).  Resultado: resolución del ganador del partido.
Variantes: previa del no favorito ≤ 0,30/0,35/0,40 × ventana +0-2 / +0-4 / +2-6 = 9.
Protocolo: por fecha ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 %; pasa si z>1 en ENTRENO y ELEGIR (n≥30); aprueba si CIEGO
ROI>0 y z>1,65 (n≥30).
Uso: python3 -I tenis_primer_set.py <tenis_ops.jsonl.gz> <salida.txt>"""
import sys, json, gzip, math, statistics as st, time
from collections import Counter, defaultdict
IN, OUT = sys.argv[1:3]
LOG = []


def P(*a):
    s = ' '.join(str(x) for x in a); LOG.append(s); print(s, flush=True)


coste = lambda p, s=0.01: p + s + 0.05 * p * (1 - p)
UMB = (0.30, 0.35, 0.40); VENT = ((0, 2), (0, 4), (2, 6))
chk = Counter(); BETS = []; DESC = []
for l in gzip.open(IN, 'rt'):
    e = json.loads(l); chk['partidos'] += 1
    ml = [m for m in e['mercados'] if m['tipo'] == 'moneyline']
    fs = [m for m in e['mercados'] if m['tipo'] == 'tennis_first_set_winner']
    if len(ml) != 1: chk['sin ganador único'] += 1; continue
    ml = ml[0]
    try: fin = [float(x) for x in ml['final']]
    except Exception: chk['sin resolución'] += 1; continue
    if max(fin) < 0.98: chk['sin resolución'] += 1; continue
    pre = [o[2] if o[1] == 0 else 1 - o[2] for o in ml['ops'] if -60 <= o[0] <= 0]
    if len(pre) < 2: chk['sin precio previo'] += 1; continue
    p0 = st.median(pre); dog = 0 if p0 < 0.5 else 1; pdog = min(p0, 1 - p0)
    if not fs: chk['sin mercado del 1.er set'] += 1; continue
    fs = fs[0]
    # mismo orden de jugadores en el mercado del set: por nombre
    nm = [str(x).lower() for x in ml['lados']]; ns = [str(x).lower() for x in fs['lados']]
    if sorted(nm) == sorted(ns): idx_set_dog = ns.index(nm[dog])
    else:   # el mercado del set a veces trae solo el apellido
        ok = [[i for i, x in enumerate(ns) if a.endswith(x) or x.endswith(a.split()[-1])] for a in nm]
        if not (len(ok[0]) == 1 and len(ok[1]) == 1 and ok[0] != ok[1]): chk['jugadores del set no casan'] += 1; continue
        idx_set_dog = ok[dog][0]
    sig = None
    for o in sorted(fs['ops']):
        if o[0] < 0: continue
        v_dog = o[2] if o[1] == idx_set_dog else 1 - o[2]
        if v_dog >= 0.97: sig = ('dog', o[0]); break
        if v_dog <= 0.03: sig = ('fav', o[0]); break
    if not sig: chk['sin fin de set detectado'] += 1; continue
    chk[f'1.er set para el {"no favorito" if sig[0] == "dog" else "favorito"}'] += 1
    if sig[0] != 'dog' or pdog > max(UMB): continue
    gana = fin[dog] > 0.5
    DESC.append((pdog, gana))
    for a, b in VENT:
        comp = [o for o in sorted(ml['ops']) if sig[1] + a <= o[0] <= sig[1] + b and o[1] == dog and 0.30 <= o[2] <= 0.85]
        if not comp: chk[f'sin compra en +{a}-{b}'] += 1; continue
        p = comp[0][2]
        for u in UMB:
            if pdog > u: continue
            c = coste(p); c0 = coste(p, 0)
            BETS.append((e['inicio'], f'previa≤{u:.2f} +{a}-{b}', (1 - c) / c if gana else -1.0, p, (1 - c0) / c0 if gana else -1.0, e.get('dep')))
P('Control:', dict(chk))
if DESC:
    P(f'No favorito (≤0,40) que gana el 1.er set: n {len(DESC)} · gana el partido {100 * st.mean(g for _, g in DESC):.1f} % · previa media {st.mean(p for p, _ in DESC):.2f}')
if not BETS: P('sin apuestas'); open(OUT, 'w').write('\n'.join(LOG)); sys.exit()
tt = sorted(set(b[0] for b in BETS)); n = len(tt); c1, c2 = tt[n // 2], tt[3 * n // 4]
P(f'Apuestas {len(BETS)} · ENTRENO < {time.strftime("%Y-%m-%d", time.gmtime(c1))} ≤ ELEGIR < {time.strftime("%Y-%m-%d", time.gmtime(c2))} ≤ CIEGO')


def stats(xs):
    n = len(xs)
    if n < 2: return dict(n=n, roi=0.0, z=0.0)
    m = sum(xs) / n; sd = math.sqrt(sum((x - m) ** 2 for x in xs) / (n - 1)) or 1
    return dict(n=n, roi=100 * m, z=m / (sd / math.sqrt(n)))


por = defaultdict(lambda: {'E': [], 'L': [], 'C': [], 'C0': [], 'p': [], 'dep': Counter()})
for t0, var, rr, p, r0, dep in BETS:
    k = 'E' if t0 < c1 else 'L' if t0 < c2 else 'C'
    por[var][k].append(rr); por[var]['p'].append(p)
    if k == 'C': por[var]['C0'].append(r0); por[var]['dep'][dep] += 1
SEL, APR, zc = [], [], 0
for var in sorted(por):
    d = por[var]; e, l, c = stats(d['E']), stats(d['L']), stats(d['C'])
    pasa = e['n'] >= 30 and l['n'] >= 30 and e['z'] > 1 and l['z'] > 1
    ap = pasa and c['n'] >= 30 and c['roi'] > 0 and c['z'] > 1.65
    zc += c['z'] > 1.65
    if pasa: SEL.append(var)
    if ap: APR.append(var)
    P(f'  {var:18s} p medio {st.mean(d["p"]):.2f} | ENTRENO n {e["n"]:4d} ROI {e["roi"]:+6.1f} z {e["z"]:+5.2f} | ELEGIR n {l["n"]:4d} ROI {l["roi"]:+6.1f} z {l["z"]:+5.2f}'
      f' | CIEGO n {c["n"]:4d} ROI {c["roi"]:+6.1f} z {c["z"]:+5.2f} (sin el céntimo {stats(d["C0"])["roi"]:+6.1f}) {dict(d["dep"])}' + ('  ← pasa' if pasa else '') + ('  ** APRUEBA' if ap else ''))
NV = len(por)
P(f'Variantes: {NV}. Pasan ENTRENO+ELEGIR: {len(SEL)} (azar ~{NV * 0.159 ** 2:.2f}). Aprueban: {len(APR)} (azar ~{NV * 0.159 ** 2 * 0.05:.3f}) {APR or "ninguna"}')
P(f'Todas en el ciego sin selección: {zc} con z>1,65 de {NV} (azar ~{0.05 * NV:.1f}).')
open(OUT, 'w').write('\n'.join(LOG) + '\n')
