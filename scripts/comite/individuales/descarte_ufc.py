"""Fuera de protocolo, solo para DESCARTAR (no puede aprobar nada): dos pistas de UFC que se quedaron sin pasar por poco o por no tener ENTRENO."""
import pickle, sys, math, statistics as st
F = [x for x in pickle.load(open(sys.argv[1], 'rb')) if None not in x['ci'] and x['res'] in 'WL']
IS = {'England': 'United Kingdom', 'Scotland': 'United Kingdom', 'Wales': 'United Kingdom', 'Northern Ireland': 'United Kingdom'}
def luch(x, k):
    p = x['prev'][k]; return sum(h['td'] for h in p) / max(1, sum(h['dur'] for h in p)) * 900 if len(p) >= 2 else None
def local(x, k): n = x['nac'][k]; return None if not n or None in x['nac'] else (n == x['pais'] or IS.get(n) == x['pais'])
def r(nom, cond):
    for a, b in ((2013, 2019), (2020, 2022), (2023, 2026)):
        for i, et in ((1, 'media'), (0, 'peor')):
            v = [(x['ci'][k][i] if x['res'] == 'WL'[k] else 0) - 1 for x in F if a <= x['f'].year <= b for k in (0, 1) if cond(x, k) and not cond(x, 1 - k)]
            print(nom, a, b, et, 'n', len(v), 'ROI', round(100 * sum(v) / len(v), 1), 'z', round(sum(v) / len(v) / (st.pstdev(v) / math.sqrt(len(v))), 2)) if len(v) > 5 else None
r('local fuera de EE. UU.', lambda x, k: x['pais'] != 'USA' and local(x, k))
r('luchador en el Apex', lambda x, k: x['apex'] and None not in (luch(x, 0), luch(x, 1)) and luch(x, k) - luch(x, 1 - k) >= 2.5)
