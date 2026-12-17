"""Directo mundial · idea 3: «velocidad» real del torneo -> total de juegos (Polymarket).
Fuentes: Sackmann (tennis_atp / tennis_wta) ya NO existe en GitHub (dic-2026: «repository not found», 404) y
tennis-data.co.uk responde 403 desde Actions; Polymarket tenis solo cubre 2025-26 (no hay ediciones anteriores).
Por eso el índice se calcula con lo que sí está permitido y sin mirar el futuro: las RONDAS YA JUGADAS de la edición actual
(el propio registro lo admite) con el resultado real frente a la línea del mercado:
 - O: % de «más» ganados en la línea principal por los partidos del mismo torneo y edición ya terminados (encogido a 50 %);
 - R: residuo medio de juegos (punto medio del intervalo que dejan las líneas resueltas − línea principal), encogido.
Torneo = prefijo del título («Limoges: …») y circuito; edición = mismos partidos con huecos < 10 días.
«Ya terminado» = empezó ≥ 4 h antes del inicio del partido a apostar. Mínimo 6 partidos previos.
Precio: «tennis_match_totals». Línea principal = mediana de -60 a 0 min más cercana a 0,5; compra = ÚLTIMA compra real del
lado elegido entre -60 y 0 min (0,20-0,80); coste p + 0,01 + 0,05·p·(1−p). Polymarket no tiene mercado de tie-break de tenis.
Variantes: índice (O, R) × (≥ p80 → más, ≥ p90 → más, ≤ p20 → menos, ≤ p10 → menos) = 8; percentiles fijados con ENTRENO.
Protocolo: ENTRENO 50 % → ELEGIR 25 % → CIEGO 25 % por fecha; pasa si z>1 en ENTRENO y ELEGIR (n≥30); aprueba CIEGO ROI>0, z>1,65.
Uso: python3 -I tenis_velocidad.py <tenis_ops.jsonl.gz> <salida.txt>"""
import sys, re, json, gzip, math, time, statistics as st
from collections import Counter, defaultdict
import numpy as np
IN, OUT = sys.argv[1:3]
LOG = []


def P(*a):
    s = ' '.join(str(x) for x in a); LOG.append(s); print(s, flush=True)


coste = lambda p, s=0.01: p + s + 0.05 * p * (1 - p)
chk = Counter(); F = []
for l in gzip.open(IN, 'rt'):
    e = json.loads(l); chk['partidos'] += 1
    tots = []
    for m in e['mercados']:
        if m['tipo'] != 'tennis_match_totals' or [str(x).lower() for x in m['lados']] != ['over', 'under']: continue
        try: fin = [float(x) for x in m['final']]; L = float(m['linea'])
        except Exception: continue
        if len(fin) != 2 or max(fin) < 0.98: continue
        tots.append((L, fin[0] > 0.5, m))
    if not tots: chk['sin totales resueltos'] += 1; continue
    tots.sort(key=lambda x: x[0])
    # intervalo del total real: por encima de la mayor línea con «más», por debajo de la menor con «menos»
    lo = max([L for L, o, _ in tots if o] or [tots[0][0] - 3]); hi = min([L for L, o, _ in tots if not o] or [tots[-1][0] + 3])
    real = (lo + hi) / 2
    mejor = None
    for L, o, m in tots:
        pre = [x[2] if x[1] == 0 else 1 - x[2] for x in m['ops'] if -60 <= x[0] <= 0]
        if len(pre) < 2: continue
        pm = st.median(pre)
        if mejor is None or abs(pm - 0.5) < abs(mejor[2] - 0.5): mejor = (L, o, pm, m)
    pre_ok = mejor is not None
    if not pre_ok:   # sin precio previo: sirve solo para el índice (línea central del abanico)
        L, o, _ = tots[len(tots) // 2]; mejor = (L, o, None, None)
    L, o, pm, m = mejor
    precios = {}
    if m:
        for lado in (0, 1):
            c = [x for x in sorted(m['ops']) if -60 <= x[0] <= 0 and x[1] == lado and 0.2 <= x[2] <= 0.8]
            if c: precios[lado] = c[-1][2]
    torneo = e['dep'] + '|' + re.sub(r'\s+', ' ', str(e['titulo']).split(':')[0].strip().lower())
    F.append(dict(t=e['inicio'], torneo=torneo, L=L, mas=o, res=max(-6, min(6, real - L)), precios=precios, apostable=pre_ok and bool(precios)))
P('Control:', dict(chk), '· partidos con totales resueltos', len(F), '· apostables', sum(x['apostable'] for x in F))
# índices con la edición en curso (solo partidos que empezaron ≥ 4 h antes)
por = defaultdict(list)
for x in sorted(F, key=lambda x: x['t']): por[x['torneo']].append(x)
for tn, xs in por.items():
    ed = 0
    for i, x in enumerate(xs):
        if i and x['t'] - xs[i - 1]['t'] > 10 * 86400: ed += 1
        x['ed'] = ed
    for i, x in enumerate(xs):
        prev = [y for y in xs[:i] if y['ed'] == x['ed'] and y['t'] <= x['t'] - 4 * 3600]
        if len(prev) >= 6:
            k = len(prev); x['O'] = (sum(y['mas'] for y in prev) + 5) / (k + 10); x['R'] = sum(y['res'] for y in prev) / (k + 10)
B = sorted([x for x in F if x['apostable'] and 'O' in x], key=lambda x: x['t']); n = len(B)
P(f'Apostables con índice: {n} · «más» gana {100 * st.mean(x["mas"] for x in B):.1f} %' if n else 'sin apostables')
if n < 100: open(OUT, 'w').write('\n'.join(LOG) + '\n'); sys.exit()
c1, c2 = B[n // 2]['t'], B[3 * n // 4]['t']
P(f'ENTRENO < {time.strftime("%Y-%m-%d", time.gmtime(c1))} ≤ ELEGIR < {time.strftime("%Y-%m-%d", time.gmtime(c2))} ≤ CIEGO')
for k in ('O', 'R'):
    v = [x[k] for x in B]; a, b = np.percentile(v, 80), np.percentile(v, 20)
    P(f'  índice {k}: «más» gana con índice alto (≥p80) {100 * st.mean(x["mas"] for x in B if x[k] >= a):.1f} % · bajo (≤p20) {100 * st.mean(x["mas"] for x in B if x[k] <= b):.1f} %'
      f' · corr(índice, residuo del propio partido) {np.corrcoef(v, [x["res"] for x in B])[0, 1]:+.3f}')


def stats(xs):
    n = len(xs)
    if n < 2: return dict(n=n, roi=0.0, z=0.0)
    m = sum(xs) / n; sd = math.sqrt(sum((x - m) ** 2 for x in xs) / (n - 1)) or 1
    return dict(n=n, roi=100 * m, z=m / (sd / math.sqrt(n)))


SEL, APR, zc, NV = [], [], 0, 0
for k in ('O', 'R'):
    ent = [x[k] for x in B if x['t'] < c1]
    for pc, lado in ((80, 0), (90, 0), (20, 1), (10, 1)):
        NV += 1; u = np.percentile(ent, pc); tr = {'E': [], 'L': [], 'C': []}
        for x in B:
            if lado not in x['precios'] or (lado == 0 and x[k] < u) or (lado == 1 and x[k] > u): continue
            p = x['precios'][lado]; c = coste(p); gana = x['mas'] if lado == 0 else not x['mas']
            tr['E' if x['t'] < c1 else 'L' if x['t'] < c2 else 'C'].append((1 - c) / c if gana else -1.0)
        e, l_, c = stats(tr['E']), stats(tr['L']), stats(tr['C'])
        pasa = e['n'] >= 30 and l_['n'] >= 30 and e['z'] > 1 and l_['z'] > 1
        ap = pasa and c['n'] >= 30 and c['roi'] > 0 and c['z'] > 1.65
        zc += c['z'] > 1.65; SEL += [k] if pasa else []; APR += [f'{k} p{pc}'] if ap else []
        P(f'  {k} {"≥" if lado == 0 else "≤"}p{pc} → {"más" if lado == 0 else "menos"} | ENTRENO n {e["n"]:4d} ROI {e["roi"]:+6.1f} z {e["z"]:+5.2f} | ELEGIR n {l_["n"]:4d} ROI {l_["roi"]:+6.1f} z {l_["z"]:+5.2f}'
          f' | CIEGO n {c["n"]:4d} ROI {c["roi"]:+6.1f} z {c["z"]:+5.2f}' + ('  ← pasa' if pasa else '') + ('  ** APRUEBA' if ap else ''))
P(f'Variantes: {NV}. Pasan ENTRENO+ELEGIR: {len(SEL)} (azar ~{NV * 0.159 ** 2:.2f}). Aprueban: {len(APR)} (azar ~{NV * 0.159 ** 2 * 0.05:.3f}) {APR or "ninguna"}')
P(f'Todas en el ciego sin selección: {zc} con z>1,65 de {NV} (azar ~{0.05 * NV:.1f}).')
open(OUT, 'w').write('\n'.join(LOG) + '\n')
