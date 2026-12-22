"""Tenis a fondo · DIRECTO con operaciones reales de Polymarket (ATP, WTA, Challenger, WTA 125, clasificaciones, Grand Slam, ITF).
Señal con lo ya cruzado; compra = primera operación real del lado elegido (≥5 $) al menos 30 s después; coste p + 0,01 + 0,05·p(1−p).
Un nulo (0,50/0,50) cuenta con su pago real de 0,50. Una apuesta por partido y variante.
D1 mapa precio previo × precio actual × minuto × lado;  D2 salto brusco (break) seguir / ir en contra;  D3 favorito gana/pierde el 1.er set;
D4 empieza el 3.er set;  D5 rematar (≥0,90…0,97) o comprar al que está casi perdido;  D7 total de juegos y 1.er set en directo.
Uso: python3 -I directo.py <base.pkl> <salida.txt> [ciego]"""
import sys, os, pickle, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from collections import Counter
from motor import *
R = pickle.load(open(sys.argv[1], 'rb')); CIEGO = len(sys.argv) > 3 and sys.argv[3]; LOG = open(sys.argv[2], 'w')
def P(*a): s = ' '.join(map(str, a)); print(s, flush=True); LOG.write(s + '\n')
GR = lambda n: 'principal' if n in ('atp', 'wta', 'gs_m', 'gs_f') else 'menor' if n in ('challenger', 'wta125') or 'clasif' in n else 'itf' if n.startswith('itf') or n == 'utr' else None
B = Libro(); chk = Counter(); inicio_real = []
bd = lambda x, cs: next((f'{a:.2f}-{b:.2f}' for a, b in zip(cs, cs[1:]) if a <= x < b), None)
CP = [.5, .6, .7, .8, .9, 1.01]; CA = [.02, .1, .2, .35, .5, .65, .8, .9, .98]
for e in R:
    g = GR(nivel(e))
    if not g: chk['fuera (dobles, júnior)'] += 1; continue
    if e['gana'] is None and not e['nulo']: chk['sin resolución'] += 1; continue
    ops = e['ml']['ops']; k = e['id']; ini = e['ini']; chk[g] += 1; chk['nulo'] += e['nulo']
    paga = lambda l: .5 if e['nulo'] else float(e['gana'] == l)
    if not len(ops): chk['sin operaciones'] += 1; continue
    pre = ops[(ops[:, 0] >= -60) & (ops[:, 0] <= -1)]
    if len(pre) < 2: chk['sin precio previo'] += 1; continue
    p0 = float(np.median(np.where(pre[:, 1] == 0, pre[:, 2], 1 - pre[:, 2])[-15:])); fav = 0 if p0 >= .5 else 1; pf = max(p0, 1 - p0); bpre = bd(pf, CP)
    t = ops[:, 0]; pfav = np.where(ops[:, 1] == fav, ops[:, 2], 1 - ops[:, 2])
    # D1
    for m in (30, 60, 90, 120):
        q = ultimo(ops, m, 3, fav)
        if q is None: continue
        ba = bd(q, CA)
        if not ba: continue
        for l, nom in ((fav, 'fav'), (1 - fav, 'dog')):
            c = compra(ops, l, m + .5, m + 5)
            if c:
                B.pon('D1 mapa', f'previo {bpre} ahora {ba} min{m} → {nom}', ini, k, c[1], paga(l))
                B.pon('D1b mapa sin minuto', f'{g} previo {bpre} ahora {ba} → {nom}', ini, k, c[1], paga(l))
    # D2 saltos
    vivo = np.nonzero((t >= 3) & (t <= 300))[0]; hecho = set()
    if len(vivo) > 10:
        tv, pv = t[vivo], pfav[vivo]; j0 = 0
        for i in range(len(vivo)):
            while tv[i] - tv[j0] > 3: j0 += 1
            if i == j0: continue
            d = pv[i] - pv[j0]
            if abs(d) < .08 or not .08 <= pv[i] <= .92: continue
            for X in (.08, .15, .25):
                if abs(d) < X or X in hecho: continue
                hecho.add(X); sube = fav if d > 0 else 1 - fav
                for a, b in ((.5, 3), (3, 8)):
                    for l, nom in ((sube, 'seguir'), (1 - sube, 'en contra')):
                        c = compra(ops, l, tv[i] + a, tv[i] + b)
                        if c:
                            B.pon('D2 salto (break)', f'{g} ≥{X:.2f} +{a:g}-{b} min {nom}', ini, k, c[1], paga(l))
                            B.pon('D2 salto (break)', f'todos ≥{X:.2f} {"a favor" if sube == fav else "contra"} del favorito +{a:g}-{b} min {nom}', ini, k, c[1], paga(l))
            if len(hecho) == 3: break
    # D3 1.er set y D4 3.er set
    for tipo in ('tennis_first_set_winner', 'tennis_set_totals'):
        for m in e['M'].values():
            if m['tipo'] != tipo or not len(m['ops']) or not m['lados'] or len(m['lados']) != 2: continue
            o = m['ops']; o = o[o[:, 0] >= 5]
            if tipo == 'tennis_first_set_winner':
                a0, a1 = [str(x).lower() for x in m['lados']]; j = e['jug']
                from base_nombres import casa
                orden = casa(m['lados'], e['ml']['lados'])
                if orden is None: chk['lados del set no casan'] += 1; continue
                v = np.where(o[:, 1] == 0, o[:, 2], 1 - o[:, 2]); w = np.nonzero((v >= .97) | (v <= .03))[0]
                if not len(w): continue
                gl = orden[0 if v[w[0]] >= .97 else 1]; ts = float(o[w[0], 0])
                q = 'favorito GANA 1.er set' if gl == fav else 'favorito PIERDE 1.er set'
                for l, nom in ((fav, 'fav'), (1 - fav, 'dog')):
                    c = compra(ops, l, ts + .5, ts + 6)
                    if c:
                        B.pon('D3 1.er set', f'{q} previo {bpre} → {nom}', ini, k, c[1], paga(l)); B.pon('D3 1.er set', f'{q} {g} → {nom}', ini, k, c[1], paga(l))
                        B.pon('D3 1.er set', f'{q} {"mujeres" if e["sexo"] == "F" else "hombres"} → {nom}', ini, k, c[1], paga(l))
            elif m['linea'] == 2.5 and not nivel(e).startswith('gs_m'):
                ov = 0 if 'over' in str(m['lados'][0]).lower() else 1
                v = np.where(o[:, 1] == ov, o[:, 2], 1 - o[:, 2]); w = np.nonzero(v >= .97)[0]
                if not len(w): continue
                ts = float(o[w[0], 0])
                for l, nom in ((fav, 'fav'), (1 - fav, 'dog')):
                    c = compra(ops, l, ts + .5, ts + 6)
                    if c: B.pon('D4 empieza 3.er set', f'previo {bpre} → {nom}', ini, k, c[1], paga(l)); B.pon('D4 empieza 3.er set', f'{g} {"mujeres" if e["sexo"] == "F" else "hombres"} → {nom}', ini, k, c[1], paga(l))
    # D5 rematar
    for U in (.90, .93, .95, .97):
        w = np.nonzero((t >= 10) & (np.maximum(pfav, 1 - pfav) >= U))[0]
        if not len(w): continue
        i = w[0]; lid = fav if pfav[i] >= .5 else 1 - fav
        c = compra(ops, lid, t[i] + .5, t[i] + 4, .85, .99); q = 'favorito' if lid == fav else 'no favorito'
        if c: B.pon('D5 rematar', f'{g} líder ({q}) llega a {U:.2f} → líder', ini, k, c[1], paga(lid))
        c = compra(ops, 1 - lid, t[i] + .5, t[i] + 4, .01, .15)
        if c: B.pon('D5 rematar', f'{g} líder ({q}) llega a {U:.2f} → rival', ini, k, c[1], paga(1 - lid))
    # D7 totales y sets en directo: primera compra real en la banda (una por mercado principal)
    for m in e['M'].values():
        if m['tipo'] not in ('tennis_match_totals', 'tennis_set_totals', 'tennis_first_set_totals', 'tennis_first_set_winner') or not len(m['ops']): continue
        try: f = [float(x) for x in m['final']]
        except Exception: continue
        if len(f) != 2 or not (max(f) > .98 or abs(f[0] - .5) < .02): continue
        for o in m['ops']:
            if o[0] < 5 or o[2] * o[3] < MIN_USD: continue
            b = bd(float(o[2]), [.05, .2, .4, .6, .8, .95])
            if not b: continue
            nom = str(m['lados'][int(o[1])]).split()[0] if 'totals' in m['tipo'] else 'compra'
            B.pon('D7 juegos/sets en directo', f'{m["tipo"][7:]} {nom} a {b}', ini, k, float(o[2]), f[int(o[1])])
P(dict(chk)); r = B.examen(P, ver_ciego=CIEGO or False)
pickle.dump(r, open(sys.argv[2] + '.pkl', 'wb'))
