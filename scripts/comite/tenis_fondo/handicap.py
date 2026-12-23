"""Tenis a fondo · Polymarket: hándicap de sets y de juegos, 2.º/3.er set y demás mercados que no estaban en tenis_ops (poly_pre / poly_itf).
H1 tipo × precio × favorito, antes de empezar (primera compra real de −30 a −1 min);  H2 los mismos en directo (min 5–300, primera compra en la banda);
H3 precio frente al teórico que implica el ganador (sets iid): 2-0 = s², y 2.º set = s;  la compra es la SIGUIENTE a la que da la señal.
Uso: python3 -I handicap.py <est.pkl> <salida.txt> [ciego]"""
import sys, os, re, pickle
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from collections import Counter
from motor import *
from base_nombres import casa
R = pickle.load(open(sys.argv[1], 'rb')); CIEGO = len(sys.argv) > 3 and sys.argv[3]; LOG = open(sys.argv[2], 'w')
def P(*a): s = ' '.join(map(str, a)); print(s, flush=True); LOG.write(s + '\n')
YA = {'moneyline', 'tennis_match_totals', 'tennis_set_totals', 'tennis_first_set_totals', 'tennis_first_set_winner'}
GR = lambda n: 'principal' if n in ('atp', 'wta', 'gs_m', 'gs_f') else 'menor' if n in ('challenger', 'wta125') or 'clasif' in n else 'itf' if n.startswith('itf') or n == 'utr' else None
bd = lambda x, cs: next((f'{a:.2f}-{b:.2f}' for a, b in zip(cs, cs[1:]) if a <= x < b), None); CO = [.02, .1, .2, .35, .5, .65, .8, .9, .98]
def set_de(p, bo5):
    lo, hi = 0., 1.
    for _ in range(30):
        s = (lo + hi) / 2; f = s ** 3 * (10 - 15 * s + 6 * s * s) if bo5 else s * s * (3 - 2 * s); lo, hi = (s, hi) if f < p else (lo, s)
    return s
B = Libro(); chk = Counter(); ej = {}
for e in R:
    n = nivel(e); g = GR(n)
    if not g: continue
    ops = e['ml']['ops']; k, ini = e['id'], e['ini']; bo5 = n.startswith('gs_m'); q0 = ultimo(ops, -30, 1440, 0); fav = None if q0 is None else 0 if q0 >= .5 else 1
    for m in e['M'].values():
        t = m['tipo']
        if t in YA or not len(m['ops']) or not m['lados'] or len(m['lados']) != 2: continue
        try: f = [float(x) for x in m['final']]
        except Exception: continue
        if len(f) != 2 or not (max(f) > .98 or abs(f[0] - .5) < .02): chk['sin resolver ' + t] += 1; continue
        chk[t] += 1; ej.setdefault((t, m['linea']), (m['preg'], m['lados']))
        o = casa(e['ml']['lados'], m['lados']); inv = None if o is None else [o.index(0), o.index(1)]     # inv[lado del mercado] = jugador
        for l in (0, 1):
            j = None if inv is None else inv[l]; sg = re.findall(r'\(([-+][\d.]+)\)', m['preg'] or ''); li = float(sg[l]) if len(sg) == 2 else None   # el signo sale de la pregunta («linea» viene sin signo fiable)
            who = '' if j is None or fav is None else ' favorito' if j == fav else ' no favorito'
            if j is None: who = ' ' + str(m['lados'][l]).split()[0][:8]
            v = f'{t.replace("tennis_", "")}{"" if li is None else f" {li:+g}"}{who}'
            c = compra(m['ops'], l, -30, -1)
            if c:
                for x in (v, f'{v} [{g}]', f'{t.replace("tennis_", "")}{who} {bd(c[1], CO)}'): B.pon('H1 antes', x, ini, k, c[1], f[l])
            for op in m['ops']:
                if op[0] < 5 or op[1] != l or op[2] * op[3] < MIN_USD: continue
                b = bd(float(op[2]), CO)
                if b: B.pon('H2 en directo', f'{t.replace("tennis_", "")}{who} {b}', ini, (k, m['preg'], l), float(op[2]), f[l])
            if j is None: continue
            for op in m['ops']:
                if op[0] > -1 or op[1] != l: continue
                pj = ultimo(ops, float(op[0]) - .01, 240, j)
                if pj is None or not .05 < pj < .95: continue
                s = set_de(pj, bo5)
                if li == -1.5 and 'handicap' in t and not bo5: te = s * s
                elif li == 1.5 and 'handicap' in t and not bo5: te = 1 - (1 - s) ** 2
                elif 'set_winner' in t: te = s
                else: break
                for d in (.03, .05, .08):
                    if te - op[2] >= d:
                        c2 = compra(m['ops'], l, float(op[0]) + .2, 0, .05, .95)
                        if c2: B.pon('H3 más barato que el teórico', f'{t.replace("tennis_", "")} {"" if li is None else f"{li:+g} "}≥{d:.2f}', ini, k, c2[1], f[l])
P(dict(chk)); P('ejemplos', list(ej.items())[:25]); r = B.examen(P, ver_ciego=CIEGO or False); pickle.dump(r, open(sys.argv[2] + '.pkl', 'wb'))
