"""Paso 3: COPIAR a los elegidos a ciegas y medir si compran antes de que se mueva la línea (CLV).

Para cada señal (primera compra de una cartera elegida en un lado de un mercado, en ELEGIR o CIEGO) se entra con
retraso de 1, 5, 15 y 60 min al precio REAL de compra de ese momento: la primera compra de un tomador en ese mismo lado
a partir de t+retraso (lo que de verdad pagó alguien que cruzó el libro), si llega en ≤ 30 min. Comisión de tomador
(sports_fees_v2) incluida. Se mantiene hasta la liquidación oficial. Apuesta de 1 unidad por señal.
CLV: precio del lado al cierre (última operación de tomador antes del inicio del partido) − precio medio de entrada,
para los elegidos y para una muestra de las demás carteras en los mismos mercados.

Entrada por stdin: filas de tomador de los mercados objetivo, ordenadas por mercado y hora (t mid o op p).
Uso: ... | python3 copiar.py <catalogo.jsonl.gz> <dir_ganadores>
"""
import sys, os, json, gzip, math, collections, bisect
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import comision

CAT, DG = sys.argv[1], sys.argv[2]
MKT = {}
for l in gzip.open(CAT, 'rt'):
    e = json.loads(l)
    for m in e['m']:
        if m['v'] > 0: MKT[m['id']] = (m['res'], m['fee'], m['gi'] or (e['ini'] if e['partido'] else None), e['dep'] if e['partido'] else 'futuros', m['mt'] or '-')
sel = json.load(open(os.path.join(DG, 'seleccion.json')))
SEL = {v: set(x) for v, x in sel['SEL'].items()}; SEL2 = {v: set(x) for v, x in sel['SEL2'].items()}
PERS = set(sel['PERS'])
SEN = collections.defaultdict(list)          # mid -> [(w, o, t, pb, usd, periodo, tipo)]
for l in gzip.open(os.path.join(DG, 'senales.tsv.gz'), 'rt'):
    c = l.rstrip('\n').split('\t')
    SEN[int(c[1])].append((c[0], int(c[2]), int(c[3]), float(c[4]), float(c[5]), int(c[6]), c[7] if len(c) > 7 else 'S'))
RET = [1, 5, 15, 60]
# resultados[(variante, periodo, retraso)] = lista de (ret, mid, pre/directo, dep)
resu = collections.defaultdict(list)
dedup = collections.defaultdict(list)
clv = collections.defaultdict(list)         # 'S'/'B'/'P' -> lista de (clv, usd)
sin_precio = collections.Counter()


def procesar(mid, filas):
    mk = MKT.get(mid); sens = SEN.get(mid)
    if not mk or not sens: return
    res, fee, gi = mk[0], mk[1], mk[2]
    compras = [[], []]           # por lado: tiempos y precios de compras de tomador
    for t, o, op, p in filas:
        if op == 'B' and o in (0, 1): compras[o].append((t, p))
    tiempos = [[x[0] for x in compras[0]], [x[0] for x in compras[1]]]
    # precio de cierre del lado 0: última operación de tomador antes del inicio (ventas del lado 1 = 1 − p)
    cierre0 = None
    if gi:
        for t, o, op, p in filas:
            if t >= gi: break
            cierre0 = p if o == 0 else 1 - p
    vistos = set()
    for w, o, ts, pb, usd, pr, tipo in sorted(sens, key=lambda x: x[2]):
        if cierre0 is not None and gi and ts < gi:
            cl = (cierre0 if o == 0 else 1 - cierre0) - pb
            clv[tipo].append((cl, usd))
            if w in PERS: clv['P'].append((cl, usd))
        if tipo != 'S': continue
        fase = 'pre' if (gi and ts < gi) else 'directo'
        for r in RET:
            t1 = ts + 60 * r
            i = bisect.bisect_left(tiempos[o], t1)
            if i >= len(compras[o]) or compras[o][i][0] > t1 + 1800: sin_precio[r] += 1; continue
            p = compras[o][i][1]
            if p >= 0.99 or p <= 0.005: sin_precio[r] += 1; continue
            ret = res[o] / p - 1 - comision(p, fee) / p
            for v in SEL:
                grupo = SEL[v] if pr == 1 else SEL2[v]
                if w in grupo:
                    resu[(v, pr, r)].append((ret, mid, fase, mk[3]))
                    if (v, pr, r, mid, o) not in vistos:
                        vistos.add((v, pr, r, mid, o)); dedup[(v, pr, r)].append((ret, mid, fase, mk[3]))
            if w in PERS and pr == 2:
                resu[('PERSISTENTES', pr, r)].append((ret, mid, fase, mk[3]))


mid_act, filas = None, []
for l in sys.stdin:
    c = l.rstrip('\n').split('\t')
    t, mid, o, op, p = int(c[0]), int(c[1]), int(c[2]), c[3], float(c[4])
    if mid != mid_act:
        if mid_act is not None: procesar(mid_act, filas)
        mid_act, filas = mid, []
    filas.append((t, o, op, p))
if mid_act is not None: procesar(mid_act, filas)


def resumen(xs):
    n = len(xs)
    if n < 2: return n, float('nan'), float('nan'), 0
    m = sum(x[0] for x in xs) / n
    sd = math.sqrt(sum((x[0] - m) ** 2 for x in xs) / (n - 1))
    return n, 100 * m, m / sd * math.sqrt(n) if sd else 0, len({x[1] for x in xs})


NOM = {1: 'ELEGIR', 2: 'CIEGO'}
print('COPIAR A CIEGAS (entrada a la primera compra real de un tomador tras el retraso, comisión incluida, hasta liquidar)')
print('sin precio ejecutable en 30 min (señales descartadas) por retraso:', dict(sin_precio))
for clave in sorted(resu, key=lambda k: (str(k[0]), k[1], k[2])):
    v, pr, r = clave
    n, roi, z, nm = resumen(resu[clave]); n2, roi2, z2, nm2 = resumen(dedup.get(clave, []))
    pre = [x for x in resu[clave] if x[2] == 'pre']; dire = [x for x in resu[clave] if x[2] == 'directo']
    print(f'  {v:24s} {NOM[pr]:7s} +{r:2d} min: n {n:6d} ({nm} mercados) ROI {roi:+6.2f} % z {z:+5.2f} | sin repetir mercado n {n2} ROI {roi2:+6.2f} % z {z2:+5.2f}'
          f' | antes del inicio n {len(pre)} ROI {resumen(pre)[1]:+6.2f} % · directo n {len(dire)} ROI {resumen(dire)[1]:+6.2f} %')
print('\nPor deporte (CIEGO, +5 min, todas las variantes juntas sin repetir señal):')
pd = collections.defaultdict(list)
for (v, pr, r), xs in resu.items():
    if pr == 2 and r == 5 and v != 'PERSISTENTES':
        for x in xs: pd[x[3]].append(x)
for d, xs in sorted(pd.items(), key=lambda x: -len(x[1])):
    n, roi, z, nm = resumen(xs); print(f'  {d:10s} n {n:6d} ROI {roi:+6.2f} % z {z:+5.2f}')
print('\nCLV (precio de cierre antes del inicio − precio medio de entrada, en céntimos; ponderado por USDC):')
for k, nom in [('S', 'elegidos (todas las variantes)'), ('P', 'persistentes'), ('B', 'muestra del resto de carteras en los mismos mercados')]:
    xs = clv.get(k, [])
    if xs:
        u = sum(x[1] for x in xs) or 1
        m = sum(x[0] * x[1] for x in xs) / u
        pos = sum(1 for x in xs if x[0] > 0) / len(xs)
        print(f'  {nom:52s} n {len(xs):7d} · CLV medio {100*m:+.2f} c · % con línea a favor {100*pos:.1f} %')
