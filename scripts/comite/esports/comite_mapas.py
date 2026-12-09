"""Comité de mercados de mapas de esports (Polymarket): ganador de serie, mapa 1/2/3, hándicap de mapas, total de mapas…
Para cada mercado: precio previo (último antes del inicio) y precio en directo (≈60 y ≈120 min tras el inicio).
Familias = juego × tipo de mercado × momento × lado (favorito / no favorito, o lado 0 / lado 1 en totales) × tramo de precio.
Prueba estricta: ENTRENO (50 %) → ELEGIR (25 %, z>1 en ambos) → EXAMEN A CIEGAS (25 % final: ROI>0, z>1,65, n≥80).
Coste: se compra a precio + 0,01 (diferencial). Uso: python3 comite_mapas.py <esports_mapas.jsonl.gz>"""
import sys, json, gzip, math, collections

VOL_MIN = float(__import__('os').environ.get('VOL_MIN', 2000))
def vivo(serie, t, ventana, distintos):
    """El precio es ejecutable solo si se movió de verdad antes de t (un precio plano suele ser el 0,50 por defecto sin operaciones)."""
    return len({v for ts, v in serie if t - ventana <= ts <= t}) >= distintos
def precio_en(serie, t):
    p = None
    for ts, v in serie:
        if ts <= t: p = v
        else: break
    return p

filas = []
tipos = collections.Counter(); descartes = collections.Counter()
for linea in gzip.open(sys.argv[1], 'rt'):
    e = json.loads(linea)
    juego = e['juego'].split('_')[0].lower()
    for m in e['mercados']:
        fin = m.get('final') or []
        if len(fin) != 2 or max(fin) < 0.98: continue      # sin resolver claramente
        gana0 = fin[0] > fin[1]
        tipo = (m.get('tipo') or 'desconocido').lower()
        tipos[tipo] += 1
        serie = m.get('serie') or []
        if not serie: continue
        ini = m.get('inicio') or e['inicio']
        for momento, t in (('previo', ini - 60), ('directo60', ini + 3600), ('directo120', ini + 7200)):
            p0 = precio_en(serie, t)
            if p0 is None or not (0.03 <= p0 <= 0.97): continue
            if momento != 'previo' and t > serie[-1][0]: continue
            if (m.get('volumen') or 0) < VOL_MIN: descartes['volumen'] += 1; continue
            if m.get('cierre') and m['cierre'] <= t + 600: descartes['ya cerrado'] += 1; continue
            if not (vivo(serie, t, 86400, 3) if momento == 'previo' else vivo(serie, t, 1800, 2)): descartes['precio plano'] += 1; continue
            filas.append(dict(t=e['inicio'], juego=juego, tipo=tipo, momento=momento, p0=p0, gana0=gana0, vol=m.get('volumen', 0)))
print('tipos de mercado resueltos:', dict(tipos.most_common()))
print('filas (mercado × momento):', len(filas), '· descartadas:', dict(descartes), '· volumen mínimo', VOL_MIN)
if not filas: sys.exit(0)
filas.sort(key=lambda r: r['t'])
n = len(filas); c1, c2 = filas[int(n * .5)]['t'], filas[int(n * .75)]['t']
def tramo(r): return 0 if r['t'] < c1 else (1 if r['t'] < c2 else 2)

def apuesta(r, lado):
    # lado: 'fav' compra el lado con precio > 0,5; 'dog' el otro; 'l0'/'l1' lado fijo (totales: más/menos)
    p0 = r['p0']
    if lado == 'fav': coge0 = p0 >= 0.5
    elif lado == 'dog': coge0 = p0 < 0.5
    else: coge0 = lado == 'l0'
    p = (p0 if coge0 else 1 - p0) + 0.01
    gana = r['gana0'] if coge0 else not r['gana0']
    return p, ((1 / p - 1) if gana else -1.0)

TR = [(0.0, 0.25), (0.25, 0.4), (0.4, 0.5), (0.5, 0.6), (0.6, 0.75), (0.75, 1.0), (0.0, 1.0)]
def stats(lst):
    if not lst: return 0, 0.0, 0.0
    g = sum(x[1] for x in lst)
    var = sum((1 - p) / p for p, _ in lst)
    return len(lst), g / len(lst), g / math.sqrt(var) if var > 0 else 0.0

grupos = collections.defaultdict(lambda: [[], [], []])
for r in filas:
    for juego in (r['juego'], 'todos'):
        for lado in ('fav', 'dog', 'l0', 'l1'):
            p, g = apuesta(r, lado)
            for a, b in TR:
                if a <= p - 0.01 < b:
                    grupos[(juego, r['tipo'], r['momento'], lado, f'{a:.2f}-{b:.2f}')][tramo(r)].append((p, g))
print('familias (variantes) examinadas:', len(grupos))
elegidas, aprob = [], []
for k, (tr, ch, bl) in grupos.items():
    n1, r1, z1 = stats(tr); n2, r2, z2 = stats(ch)
    if n1 >= 100 and n2 >= 40 and z1 > 1 and z2 > 1:
        n3, r3, z3 = stats(bl)
        elegidas.append((k, n1, r1, n2, r2, n3, r3, z3))
        if n3 >= 80 and r3 > 0 and z3 > 1.65: aprob.append(k + (('SOSPECHOSA: ROI irreal, precio no ejecutable',) if r3 > 0.3 else ()))
print(f'\nPasan entreno y elegir: {len(elegidas)}')
for k, n1, r1, n2, r2, n3, r3, z3 in sorted(elegidas, key=lambda x: -x[7])[:40]:
    print(f"  {' · '.join(k):60s} entreno {n1:5d} {r1:+.1%} | elegir {n2:4d} {r2:+.1%} | CIEGAS {n3:4d} {r3:+.1%} z={z3:+.2f}")
print(f'\nPor azar aprobarían ~{len(grupos) * 0.0013:.1f}.')
print('APRUEBAN:', aprob or 'ninguna')
