"""Ascenso automático del importe (1/01/2027). Regla escrita antes de simular: cada método empieza en 50 € (el viento NFL, en 100);
sube a 100 € cuando lleva >= 40 apuestas reales liquidadas y z frente a 0 >= 1; vuelve a 50 si deja de cumplirlo; el vigilante de siempre
lo baja a la mitad (n >= 30 y z frente a lo esperado < -1,5) o lo pausa (n >= 50 y z frente a 0 < -2). Año 2027 en orden, mes a mes.
Misma ventaja prudente y misma duda que cinco.py. Uso: ascenso.py -> salida_ascenso.json"""
import json, numpy as np, re, sys
V = float(sys.argv[1]) if len(sys.argv) > 1 else None   # prueba dura: la misma ventaja fija para todos (0 = ninguno gana)
src = open(__file__.replace('ascenso.py', 'cinco.py')).read(); M = eval('{' + re.search(r"M = \{(.*?)\n \'cero\'[^\n]*\}", src, re.S).group(0)[5:])
RE = dict(viento=0, arbitros=.05, pista=.05, descanso=.03)   # ventaja esperada que usa el vigilante (vigilante.mjs); resto 0,03
YA = dict(viento=(12, 2.96), arbitros=(5, 3.5), descanso=(3, -.02))   # apuestas reales ya liquidadas y su beneficio en unidades
r = np.random.default_rng(7); N = 20000; tot = {k: np.zeros(N) for k in ('fijo', 'ascenso')}; met = {}; alta = {}
for k, (imp, q, v, sd, _, _, ns) in M.items():
    e = v + sd * r.standard_normal(N) if V is None else np.full(N, V); p = np.clip((1 + e) / q, 0, .98); rE = RE.get(k, .03); pE = (1 + rE) / q; vE = q * q * pE * (1 - pE); n0, b0 = YA.get(k, (0, 0.)); n = np.full(N, n0); s = np.full(N, b0); g = {a: np.zeros(N) for a in tot}; na = 0; nt = 0
    for m in range(1, 13):
        for _ in range(ns.get(m, 0)):
            z0 = s / np.sqrt(np.maximum(n, 1) * (q - 1)); zE = (s - n * rE) / np.sqrt(np.maximum(n, 1) * vE)
            pausa = (n >= 50) & (z0 < -2); red = (n >= 30) & (zE < -1.5) & ~pausa; sube = (n >= 40) & (z0 >= 1) & ~pausa & ~red
            base = np.where(pausa, 0, np.where(red, imp / 2, imp)); dyn = np.where(pausa, 0, np.where(red, 25, np.where(sube | (k in ('viento', 'arbitros')), 100, 50)))
            x = np.where(r.random(N) < p, q - 1, -1.); g['fijo'] += base * x; g['ascenso'] += dyn * x; s += x; n += 1; na += (dyn == 100).mean(); nt += 1
    for a in tot: tot[a] += g[a]
    met[k] = {a: round(g[a].mean()) for a in tot}; alta[k] = round(100 * na / max(nt, 1))
f = lambda x: dict(media=round(x.mean()), malo=round(np.quantile(x, .1)), bueno=round(np.quantile(x, .9)), verde=round(100 * (x > 0).mean()), al_mes=round(x.mean() / 12))
O = dict(fijo=f(tot['fijo']), ascenso=f(tot['ascenso']), metodos=met, pct_apuestas_a_100=alta); (V is None) and json.dump(O, open(__file__.replace('ascenso.py', 'salida_ascenso.json'), 'w'), indent=1); print(json.dumps(O, ensure_ascii=False))
