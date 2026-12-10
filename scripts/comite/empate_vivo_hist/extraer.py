"""Extrae del jsonl.gz de poly_datos.py (artefacto poly-deportes) los partidos de FÚTBOL que tienen mercado de empate,
con el empate y los mercados de ganador (local/visitante), su serie de precios de −6 h a +5 h y los datos de resolución.
Uso: python3 extraer.py <poly_deportes.jsonl.gz> <salida.jsonl.gz>"""
import sys, gzip, json, re
from collections import Counter
sys.path.insert(0, __file__.rsplit('/', 3)[0] + '/comite/polymarket_deportes')
from comite_poly import grupo, tipo_de   # noqa: E402

IN, OUT = sys.argv[1:3]
n_ev = n_out = 0; dep = Counter(); preg = Counter(); vol = Counter()
with gzip.open(IN, 'rt') as f, gzip.open(OUT, 'wt') as o:
    for linea in f:
        e = json.loads(linea); n_ev += 1
        if e.get('clase') != 'partido' or grupo(e['deporte']) != 'futbol': continue
        ms = []
        for m in e['mercados']:
            t = tipo_de(e, m)
            if t not in ('empate', 'ganador'): continue
            s = [x for x in m.get('serie') or [] if -360 <= x[0] <= 300]
            if not s: continue
            ms.append(dict(tipo=t, pregunta=m.get('pregunta'), lados=m.get('lados'), final=m.get('final'), volumen=m.get('volumen'),
                           cierre=m.get('cierre'), inicio=m.get('inicio'), fee=m.get('fee'), grupo=m.get('grupo'), tipo_poly=m.get('tipo'), serie=s))
        if not any(m['tipo'] == 'empate' for m in ms): continue
        n_out += 1; dep[e['deporte']] += 1
        for m in ms:
            if m['tipo'] == 'empate':
                preg[re.sub(r'[A-Z][\w.\'-]*', 'X', str(m['pregunta']))[:60]] += 1
                v = m['volumen'] or 0; vol['<10k' if v < 1e4 else '10-50k' if v < 5e4 else '50-250k' if v < 2.5e5 else '>250k'] += 1
        o.write(json.dumps(dict(id=e['id'], titulo=e['titulo'], deporte=e['deporte'], serie=e.get('serie'), inicio=e['inicio'], mercados=ms),
                           ensure_ascii=False, separators=(',', ':')) + '\n')
print('eventos leídos', n_ev, '· fútbol con empate', n_out)
print('por liga:', dep.most_common(80))
print('plantillas de pregunta del empate:', preg.most_common(15))
print('volumen del empate:', vol)
