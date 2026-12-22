"""Cricket · «Completed match?» de Polymarket SIN pasar por cricsheet (cricsheet no lista los partidos suspendidos sin
lanzar una bola, así que emparejar con él sesga el «No» a la baja). Precio real de compra a −2 h / −24 h / −72 h frente a la
resolución oficial; protocolo por fecha. Uso: python3 cricket_completo.py <dir poly>"""
import sys, os, json, gzip, glob, datetime as dt, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from metodo import roi, coste_poly, fmt, fases
DP = sys.argv[1]
sel = [x for x in json.load(gzip.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'poly_sel.json.gz'), 'rt'))
       if x[0] == 'cric' and x[6] in ('cricket_completed_match', 'cricket_match_to_go_till')]
EV = json.load(open(os.path.join(DP, 'poly_eventos.json')))
OPS = {}
for f in glob.glob(os.path.join(DP, 'poly_ops_*.jsonl.gz')):
    for l in gzip.open(f, 'rt'):
        x = json.loads(l); OPS[x['cid']] = x['t']


def precio(tr, lado, t, h):
    lo = t.timestamp(); b = None
    for x in tr:
        if lo - h * 3600 <= x[0] <= lo and (b is None or x[0] > b[0]):
            b = x
    return None if not b else (b[1] if b[4] == lado else 1 - b[1])


filas = []
for m in sel:
    e = EV.get(str(m[1])) or {}; s = e.get('gst') or e.get('startTime')
    if not s:
        continue
    T = dt.datetime.fromisoformat(s.replace('Z', '+00:00').replace(' ', 'T'))
    if T.tzinfo is None:
        T = T.replace(tzinfo=dt.timezone.utc)
    tr = OPS.get(m[4]) or []
    lado = 1 if m[6] == 'cricket_completed_match' else 0   # «No» completo / «Sí» llega al día
    filas.append(dict(t=m[6], T=T, titulo=m[2], q=m[5], gana=float(m[9][lado]),
                      p2=precio(tr, lado, T - dt.timedelta(hours=2), 12), p24=precio(tr, lado, T - dt.timedelta(hours=24), 24),
                      p72=precio(tr, lado, T - dt.timedelta(hours=72), 48)))
for t in ('cricket_completed_match', 'cricket_match_to_go_till'):
    F = [f for f in filas if f['t'] == t]
    print(f'\n{t}: {len(F)} mercados; cobro medio del lado elegido {sum(f["gana"] for f in F) / max(1, len(F)):.3f}')
    for k in ('p2', 'p24', 'p72'):
        g = [f for f in F if f[k] is not None and 0.01 <= f[k] <= 0.6]
        if g:
            print(f'  {k}: n {len(g)} precio medio {sum(f[k] for f in g) / len(g):.3f} cobro {sum(f["gana"] for f in g) / len(g):.3f} · comprar {fmt(roi([(coste_poly(f[k]), f["gana"]) for f in g]))}')
    if t == 'cricket_completed_match':
        c1, c2 = fases([f['T'] for f in F])
        for k in ('p2', 'p24'):
            for lo, hi in ((0.01, 0.05), (0.05, 0.15), (0.15, 0.6)):
                g = [f for f in F if f[k] is not None and lo <= f[k] < hi]
                ap = lambda s: [(coste_poly(f[k]), f['gana']) for f in s]
                print(f'   {k} tramo {lo}-{hi}: ENTRENO {fmt(roi(ap([f for f in g if f["T"] < c1])))} | ELEGIR {fmt(roi(ap([f for f in g if c1 <= f["T"] < c2])))} | CIEGO {fmt(roi(ap([f for f in g if f["T"] >= c2])))}')
