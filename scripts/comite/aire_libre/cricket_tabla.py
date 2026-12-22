"""Cricket · tabla de partidos de cricsheet (todos los formatos) para el estudio del tiempo.
Por partido: fechas, formato, sede/ciudad, equipos, sorteo, resultado (ganador/empate/sin resultado/tie), método (D/L),
overs previstos, bolas jugadas, y en la 1.ª entrada: carreras y wickets del powerplay (6 overs T20, 10 ODI, 20 Test) y totales.
Uso: python3 -I cricket_tabla.py <cricsheet all_json.zip> <salida.csv>"""
import sys, json, zipfile, csv
Z, OUT = sys.argv[1:3]
z = zipfile.ZipFile(Z); filas = []
PP = {'T20': 6, 'IT20': 6, 'ODI': 10, 'ODM': 10, 'Test': 20, 'MDM': 20}
for n in z.namelist():
    if not n.endswith('.json'):
        continue
    try:
        d = json.load(z.open(n))
    except Exception:
        continue
    i = d.get('info', {}); mt = i.get('match_type')
    if mt not in PP:
        continue
    inn = [x for x in d.get('innings', []) if not x.get('super_over')]
    def tot(x, lim=None):
        r = w = b = 0
        for o in x.get('overs', []):
            if lim is not None and o['over'] >= lim:
                break
            for dl in o.get('deliveries', []):
                r += dl['runs']['total']; w += len(dl.get('wickets', []))
                if not dl.get('extras', {}).keys() & {'wides', 'noballs'}:
                    b += 1
        return r, w, b
    pp = PP[mt]
    r1, w1, b1 = tot(inn[0]) if inn else (None, None, 0)
    pr1, pw1, pb1 = tot(inn[0], pp) if inn else (None, None, 0)
    btot = sum(tot(x)[2] for x in inn)
    o = i.get('outcome', {}); t = i.get('toss', {})
    res = 'gana' if o.get('winner') else (o.get('result') or '')
    filas.append(dict(id=n[:-5], fecha=i['dates'][0], fecha_fin=i['dates'][-1], ndias=len(i['dates']), tipo=mt, genero=i.get('gender'),
                      evento=(i.get('event') or {}).get('name', ''), sede=i.get('venue', ''), ciudad=i.get('city', ''),
                      eq1=(i.get('teams') or ['', ''])[0], eq2=(i.get('teams') or ['', ''])[1], bate1=inn[0].get('team') if inn else '',
                      sorteo=t.get('winner'), decision=t.get('decision'), ganador=o.get('winner', ''), resultado=res,
                      metodo=o.get('method', ''), overs=i.get('overs', ''), ninn=len(inn), bolas=btot,
                      r1=r1, w1=w1, b1=b1, pp_r1=pr1, pp_w1=pw1, pp_b1=pb1))
cols = list(filas[0])
with open(OUT, 'w', newline='') as f:
    wr = csv.DictWriter(f, fieldnames=cols); wr.writeheader(); wr.writerows(filas)
print('partidos', len(filas))
