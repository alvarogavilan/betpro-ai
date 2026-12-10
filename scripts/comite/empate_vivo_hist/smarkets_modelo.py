"""Aplica el modelo justo del empate a las fotos del registro de Smarkets (rama smarkets-empate-vivo-registro).
Cada foto trae el marcador, el minuto desde el saque real y la mejor cuota back del empate. Sin cuota previa en el registro:
se usa pD previa = 0,27 (media de las ligas). Imprime cuota justa, cuota back, ventaja y resultado; y el balance de las
fotos con ventaja del modelo (cuota back ≥ cuota mínima) frente a las demás. Comisión 2 % sobre la ganancia.
Uso: python3 -I smarkets_modelo.py <dir_registro> <modelo_justo.json>   (o env RAMA=1 para leer con git show de origin/smarkets-empate-vivo-registro)"""
import sys, os, json, glob, math, subprocess
sys.path.insert(0, __file__.rsplit('/', 1)[0])
import modelo_justo as MJ  # noqa: E402
REG, MOD = sys.argv[1:3]
mod = json.load(open(MOD))['modelo']
PD = float(os.environ.get('PD_PREVIA', '0.27'))
res = json.load(open(f'{REG}/resultados.json')) if os.path.exists(f'{REG}/resultados.json') else {}
filas = []
for f in sorted(glob.glob(f'{REG}/fotos/*.jsonl')):
    for l in open(f):
        try: filas.append(json.loads(l))
        except Exception: pass
print(f'fotos {len(filas)} · partidos {len({f["ev"] for f in filas})} · con resultado {len(res)}')
tot = {'ventaja': [], 'sin': []}
for f in filas:
    e = f.get('empate') or {}; b = e.get('back'); mc = f.get('marcador')
    if not b or not mc or f.get('min_desde_real') is None: continue
    md = f['min_desde_real']; per = f.get('periodo') or ''
    M = 46 if per in ('half_time', 'halftime') else int(min(md if 'first' in per or md <= 47 else md - 15, 90))
    pre = (0.365, PD, 1 - PD - 0.365)
    q = MJ.predecir(mod, max(5, M), mc[0], mc[1], pre)
    if q is None: continue
    minima = 1 + (1 / q - 1) / 0.98   # cuota mínima con 2 % de comisión sobre la ganancia
    r = res.get(f['ev']); gana = None if not r else (r.get('ganador') == 'empate')
    ben = None if gana is None else ((b - 1) * 0.98 if gana else -1.0)
    if ben is not None: tot['ventaja' if b >= minima else 'sin'].append(ben)
    print(f"  {f['nombre'][:38]:38s} +{f['min_obj']} min {M:2d} {mc[0]}-{mc[1]} back {b:5.2f} justa {1/q:5.2f} mínima {minima:5.2f} "
          f"{'VENTAJA' if b >= minima else '       '} {'' if gana is None else ('empate' if gana else 'no')}")
for k, v in tot.items():
    if v: print(f'{k}: n {len(v)} beneficio medio por apuesta {sum(v)/len(v):+.3f}')
