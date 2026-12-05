"""¿Puede el especialista de tenis ATP funcionar gratis usando el precio de Polymarket (sin clave) en lugar de Pinnacle?
Mismo modelo (src/datos/tenis_modelo.json) y misma regla que py/tenis_vivo.py, con el precio de Polymarket 1 h antes como
«precio justo». Cuota de Bet365 supuesta: justa × (1 − 6 %). Pick si la cuota mínima ≤ 4, ≤ 1,08 × justa y Bet365 la alcanza.
Estado de cada jugador solo con torneos que empezaron antes del día del partido (sin mirar el futuro).
Uso: python3 tenis_poly.py <dir_tml> <polymarket.jsonl.gz> <modelo.json> <salida.json>"""
import sys, json, gzip, math, importlib.util
from datetime import datetime
spec = importlib.util.spec_from_file_location('tv', '/home/user/betpro-ai/radar-betfair/py/tenis_vivo.py'); tv = importlib.util.module_from_spec(spec); spec.loader.exec_module(tv)
dir_tml, fpoly, fmod, out = sys.argv[1:5]
modelo = json.load(open(fmod)); M = float(__import__('os').environ.get('MARGEN', '0.06'))
_, filas = tv.cargar(dir_tml); E = tv.Estado()
P = [json.loads(l) for l in gzip.open(fpoly, 'rt') if l.strip()]
P = [p for p in P if p.get('juego') == 'atp' and p.get('ganador') in (0, 1) and (p.get('precio_eq1') or {}).get('p1')]
P.sort(key=lambda p: p['inicio']); i = 0; res = []; sinjug = 0
for p in P:
    f = datetime.fromisoformat(p['inicio'].replace('Z', '+00:00')).replace(tzinfo=None); hoy = f.strftime('%Y%m%d')
    while i < len(filas) and filas[i]['tourney_date'] < hoy: E.partido(filas[i]); i += 1
    A, B = p['equipos']; a, b = E.NOMBRE.get(tv.clave(A)), E.NOMBRE.get(tv.clave(B))
    if not a or not b: sinjug += 1; continue
    pA = float(p['precio_eq1']['p1'])
    if not (0.04 < pA < 0.96): continue
    sup, cod = tv.superficie(p.get('torneo') or p.get('titulo') or '')
    p1 = tv.prob(modelo, tv.vector(E, a, b, sup, cod, f, pA)); p2 = 1 - tv.prob(modelo, tv.vector(E, b, a, sup, cod, f, 1 - pA)); pm = (p1 + p2) / 2
    for pj, pp, gana in ((pm, pA, p['ganador'] == 0), (1 - pm, 1 - pA, p['ganador'] == 1)):
        qmin = math.ceil((1 + modelo['umbral']) / pj * 100) / 100; qb = (1 - M) / pp
        if qmin <= modelo['cuota_max'] and qmin <= modelo['ratio_max_pinnacle'] / pp and qb >= qmin:
            res.append(dict(f=p['inicio'][:10], q=round(qb, 2), gana=bool(gana), r=(qb - 1) if gana else -1.0))
n = len(res); r = [x['r'] for x in res]
st = dict(partidos=len(P), sin_jugadores=sinjug, picks=n)
if n > 1:
    m = sum(r) / n; sd = (sum((x - m) ** 2 for x in r) / (n - 1)) ** 0.5
    st.update(roi=round(100 * m, 1), z=round(m / (sd or 1) * n ** 0.5, 2), acierto=round(100 * sum(x['gana'] for x in res) / n, 1))
print(st); json.dump(dict(resumen=st, picks=res), open(out, 'w'))
