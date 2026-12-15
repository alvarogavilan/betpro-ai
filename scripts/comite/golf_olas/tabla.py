"""Golf · olas: tabla de rondas (una fila por torneo y ronda 1-2) y de jugadores (una fila por torneo y jugador).
Uso: python3 -I tabla.py <dir_datos> <dir_salida>   (o golf.py tabla <dir_datos>)
"""
import os, sys, json, gzip, csv
from collections import Counter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base_golf import *  # noqa

CLAVES = ['era5_v', 'era5_r', 'hf_v', 'hf_r', 'pr_v1', 'pr_v2', 'pr_v3', 'pr_r1', 'pr_r2', 'pr_r3', 'era5_p', 'hf_p', 'era5_T']


def construir(DIR):
    evs = cargar_torneos(DIR)
    niv = Nivel()
    filas, jug = [], []
    for e in evs:
        lon = None
        if e['tour'] != 'pga':
            import glob as _g
            fs = _g.glob(os.path.join(DIR, 'viento', e['tour'], f"{e['id']}_*.json.gz"))
            if fs:
                lon = ((json.load(gzip.open(fs[0])).get('geo')) or {}).get('lon')
        R = rondas_torneo(e, lon)
        if not R:
            continue
        # media de cada ronda y campo
        base = {}
        for r, xs in R.items():
            por = {}
            for (pid, g, t, cid, st, grp) in xs:
                por.setdefault(cid, []).append(g)
            for cid, gs in por.items():
                base[(r, cid)] = media(gs)
        nivel_pre = {}
        for r, xs in R.items():
            for (pid, g, t, cid, st, grp) in xs:
                if pid not in nivel_pre:
                    nivel_pre[pid] = niv.valor(pid, e['t0'])
        info = {}
        for r in (1, 2):
            xs = R.get(r) or []
            if len(xs) < 40:
                continue
            cc = Counter(x[3] for x in xs)
            cid, ncid = cc.most_common(1)[0]
            multi = ncid < 0.9 * len(xs)
            xs = [x for x in xs if x[3] == cid]
            corte = dividir_olas([x[2] for x in xs])
            if corte is None:
                continue
            V = cargar_viento(DIR, e, cid)
            fila = {'ev': e['id'], 'gira': e['tour'], 'nombre': e['nombre'], 'fecha': (e.get('inicio') or '')[:10],
                    'ronda': r, 'campo': cid, 'multicampo': int(multi), 'n': len(xs), 'media': round(base[(r, cid)], 3)}
            olas = {}
            for (pid, g, t, c, st, grp) in xs:
                w = 'M' if t < corte else 'T'
                nv, nr = nivel_pre[pid]
                res = g - base[(r, cid)]
                exp = {}
                if V:
                    for k in CLAVES:
                        if k in V:
                            m = media_ventana(V[k], t)
                            if m is not None:
                                exp[k] = m
                olas.setdefault(w, []).append((pid, res, res - nv, exp, t, nr))
                info.setdefault(pid, {})[r] = (w, res, res - nv, g, exp, t)
            for w in 'MT':
                o = olas[w]
                fila[f'n{w}'] = len(o)
                fila[f'adj{w}'] = media([x[2] for x in o])
                fila[f'raw{w}'] = media([x[1] for x in o])
                fila[f'var{w}'] = var([x[2] for x in o])
                fila[f'h{w}'] = media([x[4] for x in o])
                for k in CLAVES:
                    vals = [x[3][k] for x in o if k in x[3]]
                    fila[f'{k}_{w}'] = round(media(vals), 3) if len(vals) >= 0.8 * len(o) else None
            fila['geo'] = json.dumps((V or {}).get('_geo')) if V else ''
            filas.append(fila)
        # inversión de olas entre R1 y R2 (control) y filas de jugador
        nuevas = []
        nombres = {j[0]: j[1] for j in e['jug']}
        for pid, d in info.items():
            if 1 in d:
                nuevas.append({'ev': e['id'], 'pid': pid, 'nombre': nombres.get(pid, ''), 'salida1': round(d[1][5]), 'fecha': (e.get('inicio') or '')[:10], 'gira': e['tour'],
                            'ola1': d[1][0], 'ola2': d[2][0] if 2 in d else '', 'g1': d[1][3], 'g2': d[2][3] if 2 in d else '',
                            'adj1': round(d[1][2], 3), 'adj2': round(d[2][2], 3) if 2 in d else '',
                            'nivel': round(nivel_pre[pid][0], 3), 'nrondas': nivel_pre[pid][1]})
        # posiciones finales y corte (de la tabla final ESPN): orden y nº de rondas jugadas
        fin = {}
        for j in e['jug']:
            nr = sum(1 for r in (j[4] or []) if r[1] is not None and ((r[6] or 0) == 18 or (e['tour'] != 'pga' and not r[6] and 55 <= r[1] <= 95)))
            fin[j[0]] = (j[2], nr, j[3])
        for row in nuevas:
            o, nr, sc = fin.get(row['pid'], (None, None, None))
            row['orden'] = o; row['rondas_jugadas'] = nr; row['total'] = sc
        jug += nuevas
        # añadir residuos al nivel (después de usar el previo)
        for r, xs in R.items():
            for (pid, g, t, cid, st, grp) in xs:
                niv.anadir(pid, e['t0'], g - base[(r, cid)])
    return filas, jug


def main(DIR, OUT):
    filas, jug = construir(DIR)
    os.makedirs(OUT, exist_ok=True)
    for nom, rows in (('rondas.csv', filas), ('jugadores.csv', jug)):
        if not rows:
            continue
        cols = []
        for r in rows:
            for k in r:
                if k not in cols:
                    cols.append(k)
        with open(os.path.join(OUT, nom), 'w', newline='') as f:
            w = csv.DictWriter(f, fieldnames=cols)
            w.writeheader(); w.writerows(rows)
    print('rondas con olas', len(filas), 'filas jugador', len(jug))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
