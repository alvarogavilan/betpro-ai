"""Vigía de los partidos virtuales (esoccer Battle 8', Valkyrie Cup, Valhalla Cup).
Cada pocos minutos lee un fichero PÚBLICO de GitHub que se regenera cada ~10 min (8nwz4fhjvz-collab/esoccer-analysetool,
data.json) con los próximos partidos, su línea principal de goles (partido y 1.ª parte) con cuotas del feed, y las series
de goles de cada pareja. Guarda la PRIMERA foto de cada partido (antes del saque) y liquida con los resultados que aparecen
en las series de la pareja. No toca ninguna casa de apuestas.
Uso: python3 vigia.py <dir_registro>   → <dir>/eventos.jsonl, <dir>/resultados.jsonl, <dir>/parejas.json"""
import sys, os, json, time, urllib.request
from datetime import datetime, timezone
URL = 'https://raw.githubusercontent.com/8nwz4fhjvz-collab/esoccer-analysetool/main/data.json'
D = sys.argv[1]; os.makedirs(D, exist_ok=True)
FE, FR, FP = (os.path.join(D, x) for x in ('eventos.jsonl', 'resultados.jsonl', 'parejas.json'))

def leer_jsonl(f):
    return [json.loads(l) for l in open(f)] if os.path.exists(f) else []

def bajar():
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(URL + f'?t={int(time.time())}', headers={'User-Agent': 'research-client/1.0'}), timeout=60) as r:
                return json.load(r)
        except Exception as e:
            print('fallo', e); time.sleep(5 * (i + 1))
    return None

def clave(src, a, b):
    x, y = sorted([str(a).lower(), str(b).lower()]); return f'{src}|{x}|{y}'

def main():
    d = bajar()
    if not d: print('sin datos'); return
    # desfase entre la hora local del fichero ("gen") y la marca UTC ("genT"), para convertir las fechas de las parejas
    off = datetime.strptime(d['gen'], '%Y-%m-%d %H:%M').replace(tzinfo=timezone.utc).timestamp() - d['genT'] / 1000
    ahora = time.time()
    ev = leer_jsonl(FE); vistos = {e['id'] for e in ev}; nuevos = 0
    with open(FE, 'a') as o:
        for e in d.get('events') or []:
            bk = e.get('bk') or {}
            if not bk.get('ft') and not bk.get('ht'): continue
            t = e['t'] / 1000
            if e['id'] in vistos or t < ahora - 60: continue   # solo fotos tomadas antes del saque
            fila = dict(id=e['id'], src=e['src'], comp=e.get('comp'), h=e['h'], a=e['a'], t=t, dur=e.get('dur'), foto=ahora,
                        ft=bk.get('ft'), ht=bk.get('ht'), f=e.get('f'), hz=e.get('hz'), th=e.get('th'), ta=e.get('ta'), bm=e.get('bm'),
                        n=e.get('n'), cd=[c[:5] for c in (e.get('cd') or []) if c[0] == 2])   # totales por equipo con cuota
            o.write(json.dumps(fila, ensure_ascii=False) + '\n'); vistos.add(e['id']); nuevos += 1
    # resultados: cada pareja trae sus últimos 10 totales (partido y 1.ª parte); al moverse la serie hay partidos nuevos
    P = json.load(open(FP)) if os.path.exists(FP) else {}
    res = []
    for src, filas in (d.get('pairs') or {}).items():
        for p in filas:
            k = clave(src, p[0], p[1]); fecha = datetime.strptime(p[2], '%Y-%m-%d %H:%M').replace(tzinfo=timezone.utc).timestamp() - off
            f, hz = list(p[3]), list(p[4])
            ant = P.get(k)
            P[k] = dict(fecha=fecha, f=f, hz=hz)
            if not ant or fecha <= ant['fecha']: continue
            # cuántos partidos nuevos: menor desplazamiento s con ant.f[s:] == f[:-s]
            s = next((s for s in range(1, len(f) + 1) if ant['f'][s:] == f[:len(f) - s] and ant['hz'][s:] == hz[:len(hz) - s]), 1)
            if len(f) > len(ant['f']) and ant['f'] == f[:len(ant['f'])]: s = len(f) - len(ant['f'])   # serie corta que solo crece
            s = min(s, 3)
            for j in range(s):   # j = 0 es el último partido jugado
                res.append(dict(k=k, src=src, fecha_ultimo=fecha, orden=j, ft=f[len(f) - 1 - j], ht=hz[len(hz) - 1 - j] if hz else None, visto=ahora, v=2))
    with open(FR, 'a') as o:
        for r in res: o.write(json.dumps(r) + '\n')
    json.dump(P, open(FP, 'w'))
    print(f'fotos nuevas {nuevos} · resultados nuevos {len(res)} · eventos totales {len(vistos)}')

main()
