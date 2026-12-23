"""Mide en papel las reglas de reglas_papel.json con el registro de Smarkets (rama mercados-registro). No descarga nada,
no avisa y no apuesta. Uso: python3 -I papel_menores.py <clon de mercados-registro> [--desde AAAA-MM-DD]
(--desde ignora la fecha de registro: solo para comprobar el programa con el periodo que dio origen a las reglas)."""
import sys, os, json, gzip, glob, math

AQUI = os.path.dirname(os.path.abspath(__file__))
D = sys.argv[1]
FORZADO = sys.argv[sys.argv.index('--desde') + 1] if '--desde' in sys.argv else None
REGLAS = json.load(open(os.path.join(AQUI, 'reglas_papel.json')))['reglas']
DEPS = {r['deporte'] for r in REGLAS}
res = {}
with gzip.open(os.path.join(D, 'resultados.jsonl.gz'), 'rt') as h:
    for l in h:
        x = json.loads(l); res[x['ev']] = x['res']
ult = {}
for f in sorted(glob.glob(os.path.join(D, 'fotos', '*.jsonl.gz'))):
    with gzip.open(f, 'rt') as h:
        for l in h:
            if not any(d in l for d in DEPS): continue
            x = json.loads(l)
            if x.get('dep') in DEPS and x['faltan'] >= 0 and (x['ev'] not in ult or x['faltan'] < ult[x['ev']]['faltan']): ult[x['ev']] = x
sal = []
for r in REGLAS:
    g, pend = [], 0
    for ev, x in ult.items():
        if x['dep'] != r['deporte'] or x['inicio'] <= (FORZADO or r['registrada']): continue
        m = next((m for m in x['merc'] if m['n'] == r['mercado']), None)
        if not m or not all((c['back'] or 0) > 1.01 for c in m['c']): continue
        if sum(1 / c['back'] for c in m['c']) - 1 >= r['margen_max']: continue
        eq = sorted((c for c in m['c'] if c['s'] != 'draw'), key=lambda c: c['back'])
        if eq[0]['back'] < r.get('favorito_min', 0): continue
        c = eq[0] if r['seleccion'] == 'favorito' else next((c for c in m['c'] if c['s'] == r['seleccion']), None)
        if not c: continue
        o = res[ev].get(c['id'], 'loser') if ev in res else None   # Smarkets no guarda las selecciones que mueren antes del final: son perdidas
        if o == 'winner': g.append((c['back'] - 1) * 0.98)
        elif o == 'loser': g.append(-1.0)
        else: pend += 1
    n = len(g); s = {'id': r['id'], 'n': n, 'sin_liquidar': pend}
    if n > 1:
        mu = sum(g) / n; sd = math.sqrt(sum((v - mu) ** 2 for v in g) / (n - 1))
        s.update(roi=round(100 * mu, 1), z=round(mu / (sd / math.sqrt(n)), 2) if sd else None)
    s['pasa'] = bool(not r.get('control') and n >= 300 and s.get('roi', 0) > 0 and (s.get('z') or 0) > 1.65)
    sal.append(s); print(json.dumps(s, ensure_ascii=False))
