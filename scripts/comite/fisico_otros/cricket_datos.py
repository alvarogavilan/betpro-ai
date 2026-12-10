"""Extrae de cricsheet (all_json.zip de la release biblioteca-datos) un CSV con un partido T20 por fila:
id, fecha, competición, sede, ciudad, equipos, sorteo, quién bate 2.º, ganador, carreras de cada entrada, overs, método (D/L).
Uso: python3 -I cricket_datos.py <all.zip> <salida.csv>"""
import sys, json, zipfile, csv
Z, OUT = sys.argv[1:3]
z = zipfile.ZipFile(Z); filas = []
for n in z.namelist():
    if not n.endswith('.json'): continue
    with z.open(n) as f:
        try: d = json.load(f)
        except Exception: continue
    i = d.get('info', {})
    if i.get('match_type') not in ('T20', 'IT20'): continue
    inn = d.get('innings', [])
    if len(inn) < 2: continue
    def tot(x):
        r = w = b = 0
        for o in x.get('overs', []):
            for dl in o.get('deliveries', []):
                r += dl['runs']['total']; w += 'wickets' in dl
                if not dl.get('extras', {}).keys() & {'wides', 'noballs'}: b += 1
        return r, w, b
    r1, w1, b1 = tot(inn[0]); r2, w2, b2 = tot(inn[1])
    o = i.get('outcome', {}); t = i.get('toss', {})
    filas.append(dict(id=n[:-5], fecha=i['dates'][0], tipo=i['match_type'], genero=i.get('gender'), evento=(i.get('event') or {}).get('name', ''),
        sede=i.get('venue', ''), ciudad=i.get('city', ''), eq1=inn[0].get('team'), eq2=inn[1].get('team'),
        sorteo=t.get('winner'), decision=t.get('decision'), ganador=o.get('winner', ''), resultado=o.get('result', ''), metodo=o.get('method', ''),
        overs=i.get('overs', 20), r1=r1, w1=w1, b1=b1, r2=r2, w2=w2, b2=b2, super_over=int(len(inn) > 2)))
csv.DictWriter(open(OUT, 'w'), fieldnames=list(filas[0])).writerows([dict(zip(filas[0], filas[0]))] + filas) if filas else None
print('partidos T20', len(filas))
