"""NFL / NCAAF. Uso: python3 fa.py <dir datos> <nfl|college-football> [abrir]"""
import sys, re, difflib
import numpy as np
from datetime import timedelta, timezone
from collections import defaultdict, Counter
from sklearn.linear_model import Ridge
from comun import *
S, LIG = sys.argv[1:3]; ABRIR = 'abrir' in sys.argv; NFL = LIG == 'nfl'
K = Kalshi(S + f"/dsuc__kal_{'nfl' if NFL else 'ncaaf'}_*.jsonl.gz"); MES = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split()
G = {r['id']: r for r in lee(S + f'/dsuc__fa_{LIG}_*.jsonl.gz') if r and len(r['p']) > 60 and r['tipo'] != 1}
G = dict(sorted(G.items(), key=lambda x: x[1]['t']))
pts = lambda r: (int(r['eq']['home']['p']), int(r['eq']['away']['p']))
pf = defaultdict(list)
for j in K.m: pf[j[:7]].append(j)
CONV = {'WSH': 'WAS', 'JAX': 'JAC', 'LAR': 'LA'}
J = {}
for i, r in G.items():
    et = datetime.fromtimestamp(ts(r['t']), timezone.utc) - timedelta(hours=5); f = f'{et:%y}{MES[et.month - 1]}{et:%d}'; h, a = r['eq']['home']['ab'], r['eq']['away']['ab']
    op = {x + y for x in (a, CONV.get(a, a)) for y in (h, CONV.get(h, h))}; c = [j for j in pf[f] if j[7:] in op]
    if len(c) == 1: J[i] = c[0]
# en universitario las siglas no siempre coinciden: solo valen los que cuadran en TODOS los totales
p2 = lambda i: sum(pts(G[i]))
ok = [m[2] == (p2(i) > m[0]) for i, j in J.items() for m in K.m[j]['TOTAL']]
malos = {i for i, j in J.items() if any(m[2] != (p2(i) > m[0]) for m in K.m[j]['TOTAL'])}
print('partidos', len(G), 'Kalshi', len(K.m), 'casados', len(J), 'con total', sum(bool(K.m[j]['TOTAL']) for j in J.values()), 'cuadran', np.mean(ok), 'malos', len(malos))
for i in malos: J.pop(i)
c1, c2 = cortes([G[i]['t'] for i in J if K.m[J[i]]['TOTAL']]); print('cortes', c1, c2); fase = lambda t: 0 if t < c1 else 1 if t < c2 else 2
A = defaultdict(list)


def ap(v, i, t, clase, si, eq=None):
    if i not in J or not t: return
    al = {eq, CONV.get(eq, eq)} if eq else set()
    q = K.compra(J[i], clase, t, si, None if clase == 'TOTAL' else (lambda m: re.sub(r'\d+$', '', m[1] or '') in al))
    if q: A[v].append((fase(G[i]['t']), *q, i))


PAS = re.compile(r"(?:\)\s*|^\s*|Shotgun\)\s*)?([A-Z][A-Za-z.'\- ]{1,28}?) (?:pass|sacked)\b") if NFL else re.compile(r"(?:^|#\d+\s+)([A-Z][A-Za-z.'\- ]{2,30}?) (?:pass|sacked)\b")
F = defaultdict(dict); fil = []
NJ = {'Kickoff', 'Official Timeout', 'Timeout', 'End Period', 'Two-minute warning', 'End of Half', 'End of Game', 'Punt', 'End of Regulation', 'Coin Toss', 'Penalty'}
for i, r in G.items():
    H = r['eq']['home']['id']; ab = {r['eq'][x]['id']: r['eq'][x]['ab'] for x in ('home', 'away')}; y = n = rz = 0; tit = {}; cu = defaultdict(Counter); ult = defaultdict(list); hecho = set(); fall = False; tt = None
    for w, per, clk, ph, pa, tipo, eq, yd, tx, sc, dist, down in r['p']:
        t = ts(w); tt = t or tt
        if tipo and tipo not in NJ and 'Kick' not in tipo and 'Field Goal' not in tipo and 'Punt' not in tipo and down:
            n += 1; y += max(min(yd or 0, 99), -20) if 'Interception' not in tipo and 'Fumble Recovery (Opponent)' not in tipo else 0; rz += (dist or 100) <= 20
            m = PAS.search(re.sub(r'\([^)]*\)', ' ', tx).strip()) if tx else None
            if m and eq:
                q = m[1].strip(); cu[eq][q] += 1; ult[eq].append(q)
                if eq not in tit and cu[eq][q] >= 3: tit[eq] = q
                if eq in tit and eq not in hecho and q != tit[eq] and ult[eq][-2:] == [q, q] and abs((ph or 0) - (pa or 0)) <= 16 and per <= 4 and not (per == 4 and int(clk.split(':')[0]) < 8):
                    hecho.add(eq); riv = [v for k, v in ab.items() if k != eq]
                    if riv: ap('Q mariscal cambiado → T Menos', i, t, 'TOTAL', False); ap('Q mariscal cambiado → hándicap en contra', i, t, 'SPREAD', True, riv[0]); ap('Q mariscal cambiado → ganador en contra', i, t, 'GAME', True, riv[0]); ap('Q mariscal cambiado → hándicap a favor', i, t, 'SPREAD', True, ab[eq])
        if tipo and 'Field Goal Missed' in tipo or (tx and re.search(r'extra point (is )?no good|kick failed|PAT (failed|MISSED)', tx, re.I)):
            m = re.search(r'(\d+) ya?r?d', tx or ''); corta = 'Field Goal' not in tipo or (m and int(m[1]) <= 45)
            if per <= 2 and corta and not fall: fall = True; ap('K patada corta o extra fallada en la 1.ª parte → T Menos', i, t, 'TOTAL', False)
        if tipo in ('End Period', 'End of Half') and per in (1, 2, 3) and (per not in r.setdefault('c', {})): r['c'][per] = (y, n, rz, (ph or 0) + (pa or 0), tt)
for m in (1, 2, 3):
    E0 = [r['c'][m] for i, r in G.items() if m in r.get('c', {}) and r['t'] < c1]
    if len(E0) < 40: print('sin datos', m); continue
    mo = Ridge(1.0).fit(np.array([e[:3] for e in E0], float), [e[3] for e in E0]); print('puntos por yarda/jugada/zona roja tras el cuarto', m, mo.coef_.round(3), round(mo.intercept_, 2), len(E0))
    for i, r in G.items():
        if m in r.get('c', {}):
            e = r['c'][m]; F['yardas', m][i] = (float(mo.predict([e[:3]])[0]) - e[3], e[4])
            if m == 2: F['ritmo', m][i] = (e[1], e[4])
if NFL and len(sys.argv) > 3 and sys.argv[3].endswith('nvp'):      # carpeta con games.csv y era5.jsonl.gz
    import csv
    gm = {g['espn']: g for g in csv.DictReader(open(sys.argv[3] + '/games.csv'))}; er = {x['game_id']: x['h'] for x in lee(sys.argv[3] + '/era5.jsonl.gz')}
    for i, r in G.items():
        g = gm.get(i); w = g and er.get(g['game_id'])
        if w and g['roof'] in ('outdoors', 'open') and w['wind_speed_10m'][0] >= 10:
            for m in (1, 2):
                if m in r.get('c', {}): ap(f'W viento ≥10 mph, tras el cuarto {m} → T Menos', i, r['c'][m][4], 'TOTAL', False)
for (k, m), D in F.items():
    b = [D[i][0] for i in D if G[i]['t'] < c1]
    for u in (10, 20):
        hi, lo = np.percentile(b, 100 - u), np.percentile(b, u)
        for i, (x, t) in D.items():
            if x >= hi: ap(f'{k}: alto {u} % tras el cuarto {m} → T Más', i, t, 'TOTAL', True)
            if x <= lo: ap(f'{k}: bajo {u} % tras el cuarto {m} → T Menos', i, t, 'TOTAL', False)
    x = []; y = []; md = []
    for i, (d, t) in D.items():
        if i not in J or fase(G[i]['t']) == 2: continue
        z = K.compra(J[i], 'TOTAL', t, True)
        if z: x.append(d); y.append(z[1]); md.append(z[2])
    diag(f'{k} {m} → Más', x, y, md)
print('cambios de mariscal detectados', len(A['Q mariscal cambiado → T Menos'])); examen(A, ABRIR)
